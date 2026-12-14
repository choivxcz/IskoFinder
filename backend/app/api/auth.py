from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..db import get_db
from ..models import Role, User, UserPreference
from ..schemas import Login, Register
from ..security import COOKIE, audit, create_token, current_user, optional_user, hash_password, hit, rate_limit, verify_password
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
