from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..db import get_db
from ..models import Role, User, UserPreference
from .. import totp
from ..schemas import Login, Register, TwoFactorCode, TwoFactorLogin
from ..security import (COOKIE, audit, create_mfa_token, create_token, current_user, hash_password, hit, optional_user,
                        rate_limit, read_mfa_token, verify_password)
from ..serializers import user_out

router = APIRouter(prefix="/auth", tags=["auth"])
_DUMMY = hash_password("timing-equalizer")


def _session(resp: Response, user: User) -> dict:
    tok = create_token(user)
    s = get_settings()
    resp.set_cookie(COOKIE, tok, httponly=True, samesite="lax", secure=not s.is_dev, max_age=s.access_token_minutes * 60, path="/")
    return {"token": tok, "user": user_out(user)}


@router.post("/register", dependencies=[rate_limit("register", 5, 60)])
def register(body: Register, request: Request, response: Response, db: Session = Depends(get_db)):
    email = body.email.lower()
    if db.scalar(select(User.id).where(func.lower(User.email) == email)):
        raise HTTPException(409, "An account with this email already exists")
    user = User(email=email, password_hash=hash_password(body.password), full_name=body.full_name.strip(), role=Role.STUDENT)
    db.add(user)
    db.flush()
    db.add(UserPreference(user_id=user.id, push_tokens=[]))
    audit(db, user, "REGISTER", "user", user.id, request=request)
    db.commit()
    return _session(response, user)


@router.post("/login", dependencies=[rate_limit("login", 10, 60)])
def login(body: Login, request: Request, response: Response, db: Session = Depends(get_db)):
    hit(db, "login-account", body.email.lower(), 10, 15 * 60)
    user = db.scalar(select(User).where(func.lower(User.email) == body.email.lower()))
    ok = verify_password(body.password, user.password_hash if user else _DUMMY)
    if not user or not ok or not user.is_active or user.deleted_at:
        raise HTTPException(401, "Incorrect email or password")
    if user.totp_enabled:  # the password alone is not enough: /auth/2fa/login finishes the sign-in
        return {"mfaRequired": True, "mfaToken": create_mfa_token(user)}
    audit(db, user, "LOGIN", "user", user.id, request=request)
    db.commit()
    return _session(response, user)


@router.post("/logout")
def logout(response: Response, user: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    if user:  # revoke every token issued so far (this device, the phone, a stolen copy)
        user.token_version = (user.token_version or 0) + 1
        db.commit()
    response.delete_cookie(COOKIE, path="/")
    return {"ok": True}


@router.get("/me")
def me(user: User = Depends(current_user)):
    return user_out(user)


@router.post("/2fa/login", dependencies=[rate_limit("login", 10, 60)])
def two_factor_login(body: TwoFactorLogin, request: Request, response: Response, db: Session = Depends(get_db)):
    claim = read_mfa_token(body.mfa_token)
    user = db.get(User, claim[0]) if claim else None
    if not user or not user.is_active or user.deleted_at or not user.totp_enabled or claim[1] != (user.token_version or 0):
        raise HTTPException(401, "Your sign-in expired. Enter your email and password again.")
    hit(db, "2fa-account", str(user.id), 5, 5 * 60)  # 6 digits: a handful of guesses, then wait
    how = None
    step = totp.check(user.totp_secret, body.code, user.totp_last_step)
    if step is not None:
        user.totp_last_step, how = step, "app"
    else:
        h = totp.hash_backup(body.code)
        if h in (user.backup_codes or []):
            user.backup_codes = [c for c in user.backup_codes if c != h]  # each backup code works once
            how = "backup code"
    if not how:
        raise HTTPException(401, "That code didn't work. Check the time on your phone, or use a backup code.")
    audit(db, user, "LOGIN", "user", user.id, {"two_step": how}, request)
    db.commit()
    return _session(response, user)


def _staff(user: User) -> User:
    if user.role == Role.STUDENT:
        raise HTTPException(403, "Two-step sign-in is for staff accounts")
    return user


@router.post("/2fa/setup")
def two_factor_setup(user: User = Depends(current_user), db: Session = Depends(get_db)):
    """A new secret for the authenticator app; nothing changes until /2fa/enable proves the app has it."""
    if _staff(user).totp_enabled:
        raise HTTPException(409, "Two-step sign-in is already on. Ask another admin to reset it if you lost your phone.")
    user.totp_secret = totp.new_secret()
    db.commit()
    return {"secret": user.totp_secret, "uri": totp.uri(user.totp_secret, user.email)}


@router.post("/2fa/enable")
def two_factor_enable(body: TwoFactorCode, request: Request, response: Response, user: User = Depends(current_user),
                      db: Session = Depends(get_db)):
    if _staff(user).totp_enabled or not user.totp_secret:
        raise HTTPException(409, "Start the setup again")
    hit(db, "2fa-account", str(user.id), 5, 5 * 60)
    step = totp.check(user.totp_secret, body.code, None)
    if step is None:
        raise HTTPException(400, "That code didn't match. Check the time on your phone and try the newest code.")
    codes = totp.new_backup_codes()
    user.totp_enabled, user.totp_last_step, user.backup_codes = True, step, [totp.hash_backup(c) for c in codes]
    user.token_version = (user.token_version or 0) + 1  # sessions opened with the password alone end here
    audit(db, user, "TWO_FACTOR_ENABLED", "user", user.id, request=request)
    db.commit()
    return {**_session(response, user), "backupCodes": codes}
