from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..db import get_db
from ..models import Role, User, UserPreference, utcnow
from .. import totp
from ..schemas import ForgotPassword, LinkToken, Login, Register, ResetPassword, TwoFactorCode, TwoFactorLogin
from ..security import (COOKIE, audit, create_link_token, create_mfa_token, create_token, current_user, hash_password, hit, optional_user,
                        rate_limit, read_link_token, read_mfa_token, verify_password)
from ..serializers import user_out
from ..services.notify import send_email

router = APIRouter(prefix="/auth", tags=["auth"])
_DUMMY = hash_password("timing-equalizer")
RESET_MINUTES = 30
CONFIRM_DAYS = 3
_BAD_LINK = "This link has expired or was already used. Ask for a new one."


def _session(resp: Response, user: User) -> dict:
    tok = create_token(user)
    s = get_settings()
    resp.set_cookie(COOKIE, tok, httponly=True, samesite="lax", secure=not s.is_dev, max_age=s.access_token_minutes * 60, path="/")
    return {"token": tok, "user": user_out(user)}


def _link(path: str, token: str) -> str:
    return f"{get_settings().web_url}/{path}#token={token}"  # after "#": browsers never send it, so it stays out of server logs


def _send_confirmation(user: User) -> bool:
    link = _link("verify-email", create_link_token(user, "verify", CONFIRM_DAYS * 24 * 60))
    return send_email(user.email, "Confirm your email for IskoFinder",
                      f"Someone, hopefully you, created an IskoFinder account with this email address.\n\nConfirm it's yours:\n{link}\n\n"
                      f"The link works for {CONFIRM_DAYS} days. If it wasn't you, ignore this email.")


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
    _send_confirmation(user)  # a failed email doesn't undo the sign-up: the app offers to send it again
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


@router.post("/verify-email/send")
def send_confirmation(user: User = Depends(current_user), db: Session = Depends(get_db)):
    if user.email_verified_at:
        return {"ok": True}
    hit(db, "verify-email", str(user.id), 3, 3600, "We've already sent this a few times. Check your spam folder, or try again in an hour.")
    if not _send_confirmation(user):
        raise HTTPException(409, "We couldn't send the email right now. Try again later.")
    return {"ok": True}


@router.post("/verify-email", dependencies=[rate_limit("email-link", 20, 300)])
def verify_email(body: LinkToken, request: Request, db: Session = Depends(get_db)):
    user = read_link_token(db, body.token, "verify")
    if not user:
        raise HTTPException(400, "This link has expired or isn't complete. Sign in and ask for a new one.")
    if not user.email_verified_at:
        user.email_verified_at = utcnow()
        audit(db, user, "EMAIL_CONFIRMED", "user", user.id, request=request)
    db.commit()
    return {"ok": True}


@router.post("/forgot-password", dependencies=[rate_limit("forgot-password", 10, 900)])
def forgot_password(body: ForgotPassword, db: Session = Depends(get_db)):
    """Same answer whether or not the account exists. Admins are left out: their password is the ADMIN_PASSWORD secret."""
    if not get_settings().smtp_host:
        raise HTTPException(409, "Password reset by email isn't available yet. Write to the contact in our privacy notice.")
    email = body.email.strip().lower()
    hit(db, "forgot-account", email, 3, 3600, "We've already sent a few links to this address. Check your spam folder, or try again in an hour.")
    user = db.scalar(select(User).where(func.lower(User.email) == email))
    if user and user.is_active and not user.deleted_at and user.role != Role.ADMIN:
        link = _link("reset-password", create_link_token(user, "reset", RESET_MINUTES))
        send_email(user.email, "Reset your IskoFinder password",
                   f"Someone asked to reset the password of your IskoFinder account.\n\nSet a new password:\n{link}\n\n"
                   f"The link works once, for {RESET_MINUTES} minutes. If it wasn't you, ignore this email: your password stays the same.")
    return {"ok": True}


@router.post("/reset-password", dependencies=[rate_limit("email-link", 20, 300)])
def reset_password(body: ResetPassword, request: Request, response: Response, db: Session = Depends(get_db)):
    user = read_link_token(db, body.token, "reset")
    if not user or user.role == Role.ADMIN:
        raise HTTPException(400, _BAD_LINK)
    user.password_hash = hash_password(body.password)
    user.token_version = (user.token_version or 0) + 1  # whoever was signed in with the old password is signed out
    user.email_verified_at = user.email_verified_at or utcnow()  # opening the link proves they own the address
    audit(db, user, "PASSWORD_RESET", "user", user.id, request=request)
    db.commit()
    response.delete_cookie(COOKIE, path="/")
    send_email(user.email, "Your IskoFinder password was changed",
               "The password of your IskoFinder account was just changed and every device was signed out.\n\n"
               f"If it wasn't you, reset it again now:\n{get_settings().web_url}/forgot-password")
    return {"ok": True}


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
