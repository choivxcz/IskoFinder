"""Two-step sign-in for staff: setup, sign-in, replay, guessing, backup codes, admin reset."""
from sqlalchemy import text

from app import totp
from app.db import SessionLocal
from app.models import Role, User
from app.security import TWO_FACTOR_SETUP, hash_password

from .test_api import register, staff


def _new_staff(email="new-admin@example.org", role=Role.ADMIN):
    with SessionLocal() as db:
        db.add(User(email=email, password_hash=hash_password("admin-password-1"), full_name="New", role=role))
        db.commit()


def _login(client, email="new-admin@example.org"):
    client.cookies.clear()
    return client.post("/api/auth/login", json={"email": email, "password": "admin-password-1"}).json()


def _enroll(client, email="new-admin@example.org"):
    h = {"Authorization": f"Bearer {_login(client, email)['token']}"}
    secret = client.post("/api/auth/2fa/setup", headers=h).json()["secret"]
    r = client.post("/api/auth/2fa/enable", json={"code": totp.code_at(secret, totp.now_step())}, headers=h)
    assert r.status_code == 200
    return secret, r.json(), h


def test_codes_match_the_standard():
    secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"  # RFC 6238 test key "12345678901234567890"
    assert totp.code_at(secret, 59 // 30) == "287082"
    assert totp.code_at(secret, 1111111109 // 30) == "081804"


def test_staff_must_set_up_two_step_before_using_the_console(client):
    _new_staff()
    h = {"Authorization": f"Bearer {_login(client)['token']}"}
    r = client.get("/api/admin/overview", headers=h)
    assert r.status_code == 403 and r.json()["detail"] == TWO_FACTOR_SETUP
    assert client.get("/api/auth/me", headers=h).json()["twoFactor"] is False

    client.cookies.clear()
    secret, out, old = _enroll(client)
    assert len(out["backupCodes"]) == 10 and out["user"]["twoFactor"] is True
    client.cookies.clear()
    assert client.get("/api/admin/overview", headers=old).status_code == 401  # password-only session ended
    assert client.get("/api/admin/overview", headers={"Authorization": f"Bearer {out['token']}"}).status_code == 200


def test_secret_is_encrypted_and_backup_codes_hashed(client):
    _new_staff()
    secret, out, _ = _enroll(client)
    with SessionLocal() as db:
        raw_secret, raw_codes = db.execute(text("select totp_secret, backup_codes from users where email='new-admin@example.org'")).one()
    assert secret not in raw_secret
    assert not any(c in str(raw_codes) for c in out["backupCodes"])


def test_password_alone_does_not_sign_staff_in(client):
    _new_staff()
    secret, out, _ = _enroll(client)
    r = _login(client)
    assert r["mfaRequired"] is True and "token" not in r
    assert not client.cookies.get("if_session")
    mfa = r["mfaToken"]
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {mfa}"}).status_code == 401  # not a session

    assert client.post("/api/auth/2fa/login", json={"mfa_token": mfa, "code": "000000"}).status_code == 401
    # the code used to switch it on was spent; the next one works, once
    nxt = totp.code_at(secret, totp.now_step() + 1)
    r = client.post("/api/auth/2fa/login", json={"mfa_token": mfa, "code": nxt})
    assert r.status_code == 200 and client.get("/api/admin/overview", headers={"Authorization": f"Bearer {r.json()['token']}"}).status_code == 200
    assert client.post("/api/auth/2fa/login", json={"mfa_token": mfa, "code": nxt}).status_code == 401  # replay


def test_backup_code_works_once(client):
    _new_staff()
    _, out, _ = _enroll(client)
    code = out["backupCodes"][0]
    mfa = _login(client)["mfaToken"]
    assert client.post("/api/auth/2fa/login", json={"mfa_token": mfa, "code": code.upper()}).status_code == 200
    mfa = _login(client)["mfaToken"]
    assert client.post("/api/auth/2fa/login", json={"mfa_token": mfa, "code": code}).status_code == 401


def test_guessing_is_cut_off(client):
    _new_staff()
    secret, _, _ = _enroll(client)
    mfa = _login(client)["mfaToken"]
    codes = [r.status_code for r in (client.post("/api/auth/2fa/login", json={"mfa_token": mfa, "code": f"{i:06d}"}) for i in range(6))]
    assert codes[-1] == 429
    good = totp.code_at(secret, totp.now_step() + 1)
    assert client.post("/api/auth/2fa/login", json={"mfa_token": mfa, "code": good}).status_code == 429


def test_forged_or_stale_mfa_tokens_are_refused(client):
    _new_staff()
    secret, out, _ = _enroll(client)
    mfa = _login(client)["mfaToken"]
    # signing out everywhere (token_version bump) also ends half-finished sign-ins
    client.post("/api/auth/logout", headers={"Authorization": f"Bearer {out['token']}"})
    assert client.post("/api/auth/2fa/login", json={"mfa_token": mfa, "code": totp.code_at(secret, totp.now_step() + 1)}).status_code == 401
    assert client.post("/api/auth/2fa/login", json={"mfa_token": out["token"], "code": "123456"}).status_code == 401  # session != mfa token


def test_students_cannot_turn_it_on_and_enrolled_staff_cannot_reroll(client):
    h = register(client)
    assert client.post("/api/auth/2fa/setup", headers=h).status_code == 403
    client.cookies.clear()
    _new_staff()
    _, out, _ = _enroll(client)
    assert client.post("/api/auth/2fa/setup", headers={"Authorization": f"Bearer {out['token']}"}).status_code == 409


def test_admin_can_reset_a_lost_phone(client):
    _new_staff("verifier@example.org", Role.VERIFIER)
    _enroll(client, "verifier@example.org")
    client.cookies.clear()
    admin = staff(client, Role.ADMIN, "root@example.org")
    vid = next(u["id"] for u in client.get("/api/admin/users", headers=admin).json()["items"] if u["email"] == "verifier@example.org")
    assert client.patch(f"/api/admin/users/{vid}", json={"reset_two_factor": True}, headers=admin).status_code == 200
    r = _login(client, "verifier@example.org")
    assert "token" in r and client.get("/api/admin/overview", headers={"Authorization": f"Bearer {r['token']}"}).status_code == 403
