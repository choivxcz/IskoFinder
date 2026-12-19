"""Authentication (bcrypt + JWT via bearer header or httpOnly cookie), RBAC, rate limiting, audit logging."""
import base64
import hashlib
import hmac
import os
import random
from datetime import timedelta

import bcrypt
import jwt
from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from .config import get_settings
from .db import get_db
from .models import AuditLog, RateHit, Role, User, utcnow

COOKIE = "if_session"
ALG = "HS256"
MFA_MINUTES = 5
TWO_FACTOR_SETUP = "Set up two-step sign-in to use the staff console"


def _prehash(pw: str) -> bytes:
    # bcrypt only reads 72 bytes; pre-hashing keeps long passphrases fully significant.
    return base64.b64encode(hashlib.sha256(pw.encode()).digest())


def hash_password(pw: str) -> str:
    return bcrypt.hashpw(_prehash(pw), bcrypt.gensalt(rounds=12)).decode()


def verify_password(pw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(_prehash(pw), hashed.encode())
    except ValueError:
        return False


def create_token(user: User) -> str:
    s = get_settings()
    now = utcnow()
    return jwt.encode({"sub": str(user.id), "role": user.role.value, "ver": user.token_version or 0, "iat": now,
                       "exp": now + timedelta(minutes=s.access_token_minutes)}, s.secret_key, algorithm=ALG)


def create_mfa_token(user: User) -> str:
    """Proves the password was right, for MFA_MINUTES; only /auth/2fa/login accepts it, never as a session."""
    s = get_settings()
    now = utcnow()
    return jwt.encode({"sub": str(user.id), "ver": user.token_version or 0, "purpose": "mfa", "iat": now,
                       "exp": now + timedelta(minutes=MFA_MINUTES)}, s.secret_key, algorithm=ALG)


def read_mfa_token(tok: str) -> tuple[int, int] | None:
    try:
        data = jwt.decode(tok, get_settings().secret_key, algorithms=[ALG])
    except jwt.PyJWTError:
        return None
    return (int(data["sub"]), data.get("ver", 0)) if data.get("purpose") == "mfa" else None


def _link_stamp(user: User, purpose: str) -> str:
    """Ties a link to the password (reset: works once) or the address (confirm) it was made for."""
    what = user.password_hash if purpose == "reset" else user.email
    return hmac.new(get_settings().secret_key.encode(), f"{purpose}:{what}".encode(), hashlib.sha256).hexdigest()[:32]


def create_link_token(user: User, purpose: str, minutes: int) -> str:
    """For links in emails. Like the mfa token it has a purpose, so it is never accepted as a session."""
    now = utcnow()
    return jwt.encode({"sub": str(user.id), "purpose": purpose, "stamp": _link_stamp(user, purpose), "iat": now,
                       "exp": now + timedelta(minutes=minutes)}, get_settings().secret_key, algorithm=ALG)


def read_link_token(db: Session, tok: str, purpose: str) -> User | None:
    try:
        data = jwt.decode(tok, get_settings().secret_key, algorithms=[ALG])
    except jwt.PyJWTError:
        return None
    if data.get("purpose") != purpose:
        return None
    user = db.get(User, int(data["sub"]), with_for_update=True)  # two clicks at once: only one may use the link
    ok = user and user.is_active and not user.deleted_at and hmac.compare_digest(data.get("stamp", ""), _link_stamp(user, purpose))
    return user if ok else None


def _token(request: Request) -> str | None:
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        return auth[7:]
    return request.cookies.get(COOKIE)


def optional_user(request: Request, db: Session = Depends(get_db)) -> User | None:
    tok = _token(request)
    if not tok:
        return None
    try:
        data = jwt.decode(tok, get_settings().secret_key, algorithms=[ALG])
    except jwt.PyJWTError:
        return None
    if data.get("purpose"):
        return None
    user = db.get(User, int(data["sub"]))
    if not user or not user.is_active or user.deleted_at or data.get("ver", 0) != (user.token_version or 0):
        return None
    return user


def current_user(user: User | None = Depends(optional_user)) -> User:
    if not user:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not signed in")
    return user


def require(*roles: Role):
    def dep(user: User = Depends(current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Insufficient permissions")
        if user.role != Role.STUDENT and not user.totp_enabled:
            raise HTTPException(status.HTTP_403_FORBIDDEN, TWO_FACTOR_SETUP)
        return user
    return dep


staff = require(Role.ADMIN, Role.VERIFIER)
admin_only = require(Role.ADMIN)

def client_ip(request: Request) -> str:
    """The visitor's address. Behind the web app's proxy (Vercel) the socket address is the proxy's, so the proxy
    sends X-Client-IP plus a shared secret; the header is ignored without that secret, so it can't be spoofed."""
    secret = get_settings().proxy_secret
    if secret and hmac.compare_digest(request.headers.get("x-proxy-secret", ""), secret):
        return request.headers.get("x-client-ip", "")[:64] or "?"
    if os.environ.get("VERCEL"):  # Vercel replaces this header with the caller's real address, so it can't be faked
        if ip := request.headers.get("x-vercel-forwarded-for", "").split(",")[0].strip():
            return ip[:64]
    return request.client.host if request.client else "?"


def hit(db: Session, bucket: str, key: str, limit: int, per_seconds: int,
        msg: str = "Too many requests, slow down a little") -> None:
    """Sliding-window limit stored in the database, so it holds across serverless instances and restarts."""
    now = utcnow()
    n = db.scalar(select(func.count()).select_from(RateHit).where(
        RateHit.bucket == bucket, RateHit.key == key, RateHit.at > now - timedelta(seconds=per_seconds)))
    if n >= limit:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, msg)
    db.add(RateHit(bucket=bucket, key=key[:320], at=now))
    if random.random() < 0.01:  # occasional cleanup; no window is longer than a day
        db.execute(delete(RateHit).where(RateHit.at < now - timedelta(days=1)))
    db.commit()


def rate_limit(bucket: str, limit: int, per_seconds: int):
    def dep(request: Request, db: Session = Depends(get_db)):
        hit(db, bucket, client_ip(request), limit, per_seconds)
    return Depends(dep)


def audit(db: Session, actor: User | None, action: str, entity_type: str | None = None, entity_id: int | None = None,
          details: dict | None = None, request: Request | None = None) -> None:
    db.add(AuditLog(actor_id=actor.id if actor else None, action=action, entity_type=entity_type, entity_id=entity_id,
                    details=details or {}, ip=client_ip(request) if request else None))
