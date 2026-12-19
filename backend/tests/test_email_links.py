"""Email confirmation and password reset."""
import re
import ssl

import pytest

from app.api import auth
from app.config import get_settings
from app.db import SessionLocal
from app.models import Role, User, UserPreference
from app.security import create_link_token, hash_password
from app.services import notify

PW = "correct horse battery"


@pytest.fixture
def mail(monkeypatch):
    sent = []
    monkeypatch.setattr(get_settings(), "smtp_host", "smtp.test")
    for m in (auth, notify):
        monkeypatch.setattr(m, "send_email", lambda to, subject, body: sent.append((to, subject, body)) or True)
    return sent


def join(client, email="ana@example.org"):
    r = client.post("/api/auth/register", json={"email": email, "password": PW, "full_name": "Ana", "accept_privacy": True}).json()
    client.cookies.clear()
    return {"Authorization": f"Bearer {r['token']}"}, r["user"]


def token(body):
    return re.search(r"#token=(\S+)", body).group(1)


def test_confirming_the_address(client, mail):
    h, u = join(client)
    assert u["confirmEmail"] and mail[0][0] == "ana@example.org" and "localhost:3000/verify-email#token=" in mail[0][2]
    t = token(mail[0][2])
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {t}"}).status_code == 401  # not a session
    assert client.post("/api/auth/reset-password", json={"token": t, "password": "another long one"}).status_code == 400  # wrong purpose
    assert client.post("/api/auth/verify-email", json={"token": t + "x"}).status_code == 400
    assert client.post("/api/auth/verify-email", json={"token": t}).status_code == 200
    assert client.get("/api/auth/me", headers=h).json()["confirmEmail"] is False


def test_reset_works_once_and_ends_every_session(client, mail):
    h, _ = join(client)
    mail.clear()
    assert client.post("/api/auth/forgot-password", json={"email": " ANA@example.org "}).status_code == 200
    t = token(mail[0][2])
    assert client.post("/api/auth/reset-password", json={"token": t, "password": "short"}).status_code == 422
    assert client.post("/api/auth/reset-password", json={"token": t, "password": "a brand new one"}).status_code == 200
    assert client.get("/api/auth/me", headers=h).status_code == 401  # signed out everywhere
    assert client.post("/api/auth/reset-password", json={"token": t, "password": "used a second time"}).status_code == 400
    assert client.post("/api/auth/login", json={"email": "ana@example.org", "password": PW}).status_code == 401
    r = client.post("/api/auth/login", json={"email": "ana@example.org", "password": "a brand new one"})
    assert r.status_code == 200 and r.json()["user"]["confirmEmail"] is False  # the link proved the address
    assert "was changed" in mail[-1][1]


def test_forgot_password_gives_nothing_away(client, mail):
    join(client)
    with SessionLocal() as db:
        db.add(User(email="boss@example.org", password_hash=hash_password(PW), full_name="Boss", role=Role.ADMIN))
        db.add(User(email="off@example.org", password_hash=hash_password(PW), full_name="Off", role=Role.STUDENT, is_active=False))
        db.commit()
        boss = create_link_token(db.query(User).filter_by(email="boss@example.org").one(), "reset", 30)
        old = create_link_token(db.query(User).filter_by(email="ana@example.org").one(), "reset", -1)
    mail.clear()
    got = [client.post("/api/auth/forgot-password", json={"email": e}) for e in ("ana@example.org", "nobody@example.org", "boss@example.org", "off@example.org")]
    assert {(r.status_code, r.text) for r in got} == {(200, got[0].text)} and [m[0] for m in mail] == ["ana@example.org"]
    for t in (boss, old, "junk"):
        assert client.post("/api/auth/reset-password", json={"token": t, "password": "a brand new one"}).status_code == 400
    codes = [client.post("/api/auth/forgot-password", json={"email": "ana@example.org"}).status_code for _ in range(3)]
    assert codes == [200, 200, 429]  # nobody can flood an inbox


def test_without_an_email_service_nothing_is_promised(client):
    h, u = join(client)  # sign-up still works
    assert u["confirmEmail"] is False
    assert client.post("/api/auth/forgot-password", json={"email": "ana@example.org"}).status_code == 409
    assert client.post("/api/auth/verify-email/send", headers=h).status_code == 409


def test_reminders_go_only_to_confirmed_addresses(client, mail):
    from app.models import utcnow
    _, u = join(client)
    mail.clear()
    with SessionLocal() as db:
        db.get(UserPreference, u["id"]).channel_email = True
        notify.notify(db, u["id"], "DEADLINE", "t", "b", scholarship_id=None, dedupe_key="1")
        assert not mail
        db.get(User, u["id"]).email_verified_at = utcnow()
        notify.notify(db, u["id"], "DEADLINE", "t", "b", scholarship_id=None, dedupe_key="2")
        assert len(mail) == 1


def test_mail_server_certificate_is_checked(monkeypatch):
    seen = {}

    class Smtp:
        def __init__(self, *a, **k): pass
        def __enter__(self): return self
        def __exit__(self, *a): pass
        def starttls(self, context): seen["tls"] = context
        def send_message(self, m): seen["to"] = m["To"]

    monkeypatch.setattr(notify.smtplib, "SMTP", Smtp)
    monkeypatch.setattr(get_settings(), "smtp_host", "smtp.test")
    assert notify.send_email("a@example.org", "s", "b")
    assert seen["tls"].verify_mode == ssl.CERT_REQUIRED and seen["tls"].check_hostname and seen["to"] == "a@example.org"
