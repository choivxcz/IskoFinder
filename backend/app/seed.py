"""Seed: admin account + registry of real public discovery sources (disabled until an admin reviews them).
    python -m app.seed                       # needs ADMIN_EMAIL / ADMIN_PASSWORD env vars
    python -m app.seed --demo                # also loads the SYNTHETIC demo dataset + demo accounts (dev only)
No scholarship listings are hardcoded: demo records are produced by running synthetic announcements through
the real pipeline, and every one of them is flagged is_demo."""
import argparse
from .config import get_settings
import os
import sys

from sqlalchemy import select

from .db import SessionLocal
from .models import (
    EduLevel, FinancialProfile, Provider, ProviderType as PT, Role, Source, SourceKind as SK, StudentProfile, User,
    UserPreference, utcnow,
)
from .security import hash_password, verify_password
from .services.connectors import FetchedItem
from .services.pipeline import ingest, rematch_user, sync_common_searches, sync_official_searches, unhide_backed_previews
from .synthetic import announcements

# Real, publicly accessible scholarship information pages. Disabled by default: an admin enables each after
# checking the site's terms; connectors honour robots.txt.
REAL_SOURCES = [
    ("CHED (Commission on Higher Education)", SK.WEBPAGE, "https://ched.gov.ph/", PT.GOVERNMENT, True),
    ("DOST Science Education Institute", SK.WEBPAGE, "https://www.sei.dost.gov.ph/", PT.GOVERNMENT, True),
    ("UniFAST", SK.WEBPAGE, "https://unifast.gov.ph/", PT.GOVERNMENT, True),
    ("OWWA Education Programs", SK.WEBPAGE, "https://owwa.gov.ph/", PT.GOVERNMENT, True),
    ("SM Foundation news", SK.WEBPAGE, "https://www.sm-foundation.org/news/", PT.FOUNDATION, True),
    ("Web search: PH scholarships now open", SK.WEB_SEARCH, "Philippines scholarship now accepting applications 2027", PT.OTHER, False),
    ("Web search: LGU scholarships", SK.WEB_SEARCH, "LGU scholarship program Philippines application requirements deadline", PT.LGU, False),
    ("Facebook: DOST-SEI page (needs Graph API approval)", SK.FACEBOOK_PAGE, "DOSTSEI", PT.GOVERNMENT, False),
]


def upsert_user(db, email, password, name, role) -> User:
    u = db.scalar(select(User).where(User.email == email))
    if not u:
        u = User(email=email, password_hash=hash_password(password), full_name=name, role=role)
        db.add(u)
        db.flush()
        db.add(UserPreference(user_id=u.id, push_tokens=[]))
    return u


def sync_admin_password(u: User, password: str) -> None:
    """ADMIN_PASSWORD is the only way to change the admin's password. A new one also ends every session and clears
    two-step sign-in, so whoever knew the old password keeps nothing."""
    if verify_password(password, u.password_hash):
        return
    u.password_hash, u.token_version = hash_password(password), (u.token_version or 0) + 1
    u.totp_enabled, u.totp_secret, u.totp_last_step, u.backup_codes = False, None, None, []


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--demo", action="store_true", help="load synthetic demo data (development only)")
    args = ap.parse_args()
    if args.demo and not get_settings().is_dev:
        sys.exit("--demo creates accounts with published passwords; it only runs with ENV=development")
    email, pw = os.environ.get("ADMIN_EMAIL"), os.environ.get("ADMIN_PASSWORD")
    with SessionLocal() as db:
        if email and pw:
            sync_admin_password(upsert_user(db, email.lower(), pw, "Administrator", Role.ADMIN), pw)
            print(f"admin: {email}")
        elif not args.demo:
            sys.exit("Set ADMIN_EMAIL and ADMIN_PASSWORD to create the administrator account")
        for name, kind, url, cat, official in REAL_SOURCES:
            if db.scalar(select(Source).where(Source.name == name)):
                continue
            prov = None
            if kind == SK.WEBPAGE:
                prov = db.scalar(select(Provider).where(Provider.name == name)) or Provider(
                    name=name, type=cat, website=url, is_official=official)
            db.add(Source(name=name, kind=kind, url=url, category=cat, provider=prov, enabled=False,
                          interval_minutes=24 * 60, next_scan_at=utcnow()))
        db.commit()
        print(f"sources registered: {len(REAL_SOURCES)} (disabled until reviewed)")
        print(f"common name searches queued: {sync_common_searches(db)}")
        print(f"official-site searches added: {sync_official_searches(db)}")
        print(f"programs named in several posts shown again: {unhide_backed_previews(db)}")

        if args.demo:
            upsert_user(db, "admin@demo.iskolarfinder.local", "demo-admin-pass", "Demo Admin", Role.ADMIN)
            upsert_user(db, "verifier@demo.iskolarfinder.local", "demo-verifier-pass", "Demo Verifier", Role.VERIFIER)
            student = upsert_user(db, "student@demo.iskolarfinder.local", "demo-student-pass", "Juan dela Cruz", Role.STUDENT)
            if not student.profile:
                db.add(StudentProfile(user_id=student.id, citizenship="Filipino", region="IV-A", province="Laguna",
                                      municipality="Santa Cruz", education_level=EduLevel.COLLEGE, course="BS Computer Science",
                                      degree_program="BS Computer Science", year_level=1, gwa=1.5, consent_sensitive_at=utcnow()))
                db.add(FinancialProfile(user_id=student.id, monthly_household_income="12000", household_members=5))
            src = db.scalar(select(Source).where(Source.name == "Demo dataset (synthetic)")) or Source(
                name="Demo dataset (synthetic)", kind=SK.MANUAL, category=PT.OTHER, enabled=False,
                config={"note": "Synthetic announcements for development; not real scholarships"})
            db.add(src)
            db.commit()
            for a in announcements():
                outcome, s = ingest(db, FetchedItem(url=a["url"], title=a["title"], text=a["text"]), src, None, is_demo=True)
                print(f"  {a['key']:<16} {outcome:<16} {s.title if s else ''}")
                db.commit()
            db.refresh(student)
            rematch_user(db, student)
            db.commit()
            print("demo accounts: student@demo.iskolarfinder.local / demo-student-pass, "
                  "verifier@demo.iskolarfinder.local / demo-verifier-pass, admin@demo.iskolarfinder.local / demo-admin-pass")


if __name__ == "__main__":
    main()
