"""Authentication (bcrypt + JWT via bearer header or httpOnly cookie), RBAC, rate limiting, audit logging."""
import base64
import hashlib
import time
from collections import defaultdict, deque
from datetime import timedelta

import bcrypt
import jwt
from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from .config import get_settings
from .db import get_db
from .models import AuditLog, Role, User, utcnow

COOKIE = "if_session"
ALG = "HS256"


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
    return jwt.encode({"sub": str(user.id), "role": user.role.value, "iat": now,
                       "exp": now + timedelta(minutes=s.access_token_minutes)}, s.secret_key, algorithm=ALG)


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
    user = db.get(User, int(data["sub"]))
    if not user or not user.is_active or user.deleted_at:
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
        return user
    return dep


staff = require(Role.ADMIN, Role.VERIFIER)
admin_only = require(Role.ADMIN)

# shortcut: per-process sliding window; use Redis (e.g. slowapi + redis) when running several API replicas.
_hits: dict[tuple[str, str], deque] = defaultdict(deque)


def rate_limit(bucket: str, limit: int, per_seconds: int):
    def dep(request: Request):
        key = (bucket, request.client.host if request.client else "?")
        q, now = _hits[key], time.monotonic()
        while q and now - q[0] > per_seconds:
            q.popleft()
        if len(q) >= limit:
            raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many requests, slow down a little")
        q.append(now)
    return Depends(dep)


def audit(db: Session, actor: User | None, action: str, entity_type: str | None = None, entity_id: int | None = None,
          details: dict | None = None, request: Request | None = None) -> None:
    db.add(AuditLog(actor_id=actor.id if actor else None, action=action, entity_type=entity_type, entity_id=entity_id,
                    details=details or {}, ip=request.client.host if request and request.client else None))
