"""In-app notifications (always) + Expo push and SMTP email (when enabled and configured).
Idempotent: (user_id, dedupe_key) is unique, so re-running a job never duplicates a notification."""
import logging
import smtplib
import ssl
from email.message import EmailMessage

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..models import Notification, User, UserPreference

log = logging.getLogger(__name__)

PREF_FOR_KIND = {"NEW_MATCH": "notify_new_match", "OPENING": "notify_status_changes", "DEADLINE": "notify_deadlines",
                 "STATUS_CHANGE": "notify_status_changes", "REQUIREMENT_CHANGE": "notify_status_changes",
                 "NEARBY_NEW": "notify_nearby"}


def prefs(db: Session, user_id: int) -> UserPreference:
    p = db.get(UserPreference, user_id)
    if not p:
        p = UserPreference(user_id=user_id, push_tokens=[])
        db.add(p)
        db.flush()
    return p


def notify(db: Session, user_id: int, kind: str, title: str, body: str, *, scholarship_id: int | None, dedupe_key: str) -> bool:
    p = prefs(db, user_id)
    if not getattr(p, PREF_FOR_KIND.get(kind, "notify_new_match"), True):
        return False
    if db.scalar(select(Notification.id).where(Notification.user_id == user_id, Notification.dedupe_key == dedupe_key)):
        return False
    db.add(Notification(user_id=user_id, kind=kind, title=title, body=body, scholarship_id=scholarship_id, dedupe_key=dedupe_key))
    db.flush()
    s = get_settings()
    if p.channel_push and p.push_tokens and s.expo_push_enabled:
        _push(p.push_tokens, title, body, {"scholarshipId": scholarship_id})
    if p.channel_email and s.smtp_host:
        user = db.get(User, user_id)
        if user and user.email_verified_at:  # never send reminders to an address its owner hasn't confirmed
            send_email(user.email, title, body + "\n\nManage notifications in your IskoFinder settings.")
    return True


def _push(tokens: list[str], title: str, body: str, data: dict) -> None:
    try:
        httpx.post("https://exp.host/--/api/v2/push/send", timeout=10,
                   json=[{"to": t, "title": title, "body": body, "data": data, "sound": "default"} for t in tokens])
    except httpx.HTTPError as e:
        log.warning("expo push failed: %s", e)


def send_email(to: str, subject: str, body: str) -> bool:
    s = get_settings()
    if not s.smtp_host:
        return False
    msg = EmailMessage()
    msg["From"], msg["To"], msg["Subject"] = s.smtp_from, to, subject
    msg.set_content(body)
    try:
        with smtplib.SMTP(s.smtp_host, s.smtp_port, timeout=15) as smtp:
            smtp.starttls(context=ssl.create_default_context())  # without a context Python skips the certificate check
            if s.smtp_user:
                smtp.login(s.smtp_user, s.smtp_password)
            smtp.send_message(msg)
        return True
    except (OSError, smtplib.SMTPException) as e:
        log.warning("email failed: %s", type(e).__name__)  # the full error can contain the address
        return False
