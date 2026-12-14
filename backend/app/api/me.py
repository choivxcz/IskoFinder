"""Student-facing endpoints: profile, consent, recommendations, saved list, application tracker, notifications."""
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from ..db import get_db
from ..models import (
    Application, ApplicationDocument, AuditLog, FinancialProfile, MatchResult, Notification, SavedScholarship,
    Scholarship, ScholarshipStatus as S, StudentMatch, StudentProfile, User, utcnow,
)
from ..ph_geo import region_of
from ..schemas import ApplicationIn, ApplicationPatch, DeviceIn, DocumentIn, DocumentPatch, FinancialIn, PreferencesIn, ProfileIn
from ..security import COOKIE, audit, current_user
from ..serializers import application_out, card, notification_out
from ..services.assistant import STATUS_RANK, TIER
from ..services.matching import facts_from_user, outside_area
from ..services.notify import prefs
from ..services.pipeline import rematch_user, visible_filter

router = APIRouter(prefix="/me", tags=["me"])
LOAD = (selectinload(Scholarship.criteria), selectinload(Scholarship.benefits), selectinload(Scholarship.periods),
        selectinload(Scholarship.provider))


def profile_dict(u: User) -> dict:
    p, f = u.profile, u.financial
    consented = bool(p and p.consent_sensitive_at)
    return {
        "fullName": u.full_name, "email": u.email,
        "birthDate": p.birth_date.isoformat() if p and p.birth_date else None,
        "citizenship": p.citizenship if p else None, "region": p.region if p else None, "province": p.province if p else None,
        "municipality": p.municipality if p else None, "barangay": p.barangay if p else None,
        "educationLevel": p.education_level.value if p and p.education_level else None, "school": p.school if p else None,
        "degreeProgram": p.degree_program if p else None, "course": p.course if p else None,
        "yearLevel": p.year_level if p else None, "gwa": p.gwa if p else None,
        "achievements": p.achievements if p else None, "previousScholarships": p.previous_scholarships if p else None,
        "sensitiveConsentAt": p.consent_sensitive_at.isoformat() if consented else None,
        "financial": {
            "monthlyHouseholdIncome": float(f.monthly_household_income) if f.monthly_household_income else None,
            "householdMembers": f.household_members, "dependents": f.dependents, "parentEmployment": f.parent_employment,
            "specialCategories": [x for x in (f.special_categories or "").split(",") if x],
            "otherCircumstances": f.other_circumstances,
        } if consented and f else None,
    }


@router.get("/profile")
def get_profile(user: User = Depends(current_user)):
    return profile_dict(user)


@router.put("/profile")
def put_profile(body: ProfileIn, request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)):
    p = user.profile or StudentProfile(user_id=user.id)
    data = body.model_dump(exclude_unset=True)
    if "full_name" in data:
        user.full_name = data.pop("full_name")
    for k, v in data.items():
        setattr(p, k, v)
    if p.province and not data.get("region"):
        p.region = region_of(p.province)
    db.add(p)
    db.flush()
    db.refresh(user)
    rematch_user(db, user)
    audit(db, user, "PROFILE_UPDATE", "user", user.id, {"fields": sorted(data)}, request)
    db.commit()
    return profile_dict(user)


@router.put("/financial")
def put_financial(body: FinancialIn, request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if not body.consent:
        raise HTTPException(400, "Consent is required to store financial or special-category information")
    if not user.profile:
        raise HTTPException(400, "Complete your basic profile first")
    f = user.financial or FinancialProfile(user_id=user.id)
    f.monthly_household_income = str(body.monthly_household_income) if body.monthly_household_income is not None else None
    f.household_members, f.dependents = body.household_members, body.dependents
    f.parent_employment, f.other_circumstances = body.parent_employment, body.other_circumstances
    f.special_categories = ",".join(body.special_categories) if body.special_categories is not None else None
    user.profile.consent_sensitive_at = utcnow()
    db.add(f)
    db.flush()
    db.refresh(user)
    rematch_user(db, user)
    audit(db, user, "SENSITIVE_CONSENT_GIVEN", "user", user.id, request=request)
    db.commit()
    return profile_dict(user)


@router.delete("/financial")
def withdraw_consent(request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Withdrawing consent erases the sensitive data, not just hides it."""
    if user.financial:
        db.delete(user.financial)
    if user.profile:
        user.profile.consent_sensitive_at = None
    db.flush()
    db.refresh(user)
    rematch_user(db, user)
    audit(db, user, "SENSITIVE_CONSENT_WITHDRAWN", "user", user.id, request=request)
    db.commit()
    return profile_dict(user)


@router.get("/export")
def export(user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Data portability (DPA right to data portability / access)."""
    apps = db.scalars(select(Application).where(Application.user_id == user.id)).all()
    return {
        "exportedAt": utcnow().isoformat(), "account": {"email": user.email, "fullName": user.full_name, "createdAt": user.created_at.isoformat()},
        "profile": profile_dict(user),
        "preferences": {k: getattr(prefs(db, user.id), k) for k in ("notify_new_match", "notify_deadlines", "notify_status_changes",
                                                                    "notify_nearby", "channel_email", "channel_push", "deadline_reminder_days")},
        "saved": [s for s in db.scalars(select(SavedScholarship.scholarship_id).where(SavedScholarship.user_id == user.id))],
        "applications": [application_out(a) for a in apps],
        "matches": [{"scholarshipId": m.scholarship_id, "result": m.result.value, "score": m.score}
                    for m in db.scalars(select(StudentMatch).where(StudentMatch.user_id == user.id))],
        "notifications": [notification_out(n) for n in db.scalars(select(Notification).where(Notification.user_id == user.id))],
        "activity": [{"action": a.action, "at": a.created_at.isoformat()} for a in
                     db.scalars(select(AuditLog).where(AuditLog.actor_id == user.id).order_by(AuditLog.id.desc()).limit(500))],
    }


@router.delete("")
def delete_account(request: Request, response: Response, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Erasure: the account and everything tied to it is deleted (FK cascades); audit rows keep no personal data."""
    uid = user.id
    audit(db, None, "ACCOUNT_DELETED", "user", uid, request=request)
    db.delete(user)
    db.commit()
    response.delete_cookie(COOKIE, path="/")
    return {"ok": True}


# ---------- preferences & devices ----------
PREF_FIELDS = ("notify_new_match", "notify_deadlines", "notify_status_changes", "notify_nearby", "channel_email",
               "channel_push", "deadline_reminder_days")


@router.get("/preferences")
def get_prefs(user: User = Depends(current_user), db: Session = Depends(get_db)):
    p = prefs(db, user.id)
    db.commit()
    return {k: getattr(p, k) for k in PREF_FIELDS} | {"pushDevices": len(p.push_tokens or [])}


@router.put("/preferences")
def put_prefs(body: PreferencesIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    p = prefs(db, user.id)
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(p, k, v)
    db.commit()
    return {k: getattr(p, k) for k in PREF_FIELDS} | {"pushDevices": len(p.push_tokens or [])}


@router.post("/devices")
def add_device(body: DeviceIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    p = prefs(db, user.id)
    p.push_tokens = list(dict.fromkeys([*(p.push_tokens or []), body.expo_push_token]))[-5:]
    db.commit()
    return {"ok": True}


# ---------- notifications ----------
@router.get("/notifications")
def notifications(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(Notification).where(Notification.user_id == user.id).order_by(Notification.id.desc()).limit(100)).all()
    return {"items": [notification_out(n) for n in rows], "unread": sum(1 for n in rows if not n.read_at)}


@router.post("/notifications/read")
def read_all(user: User = Depends(current_user), db: Session = Depends(get_db)):
    for n in db.scalars(select(Notification).where(Notification.user_id == user.id, Notification.read_at.is_(None))):
        n.read_at = utcnow()
    db.commit()
    return {"ok": True}


# ---------- recommendations & dashboard ----------
def _ranked(db: Session, user: User, include_all: bool = False):
    rows = db.execute(select(StudentMatch, Scholarship).join(Scholarship, Scholarship.id == StudentMatch.scholarship_id)
                      .where(StudentMatch.user_id == user.id, *visible_filter()).options(*[o for o in LOAD])).all()
    saved = set(db.scalars(select(SavedScholarship.scholarship_id).where(SavedScholarship.user_id == user.id)))
    far = date(2999, 1, 1)
    facts = facts_from_user(user)
    rows = [(m, s) for m, s in rows if not outside_area(s, facts)
            and (include_all or (m.result != MatchResult.NOT_QUALIFIED and s.status not in (S.CLOSED, S.SUSPENDED)))]
    rows.sort(key=lambda r: (TIER[r[0].result], STATUS_RANK.get(r[1].status, 9),
                             (r[1].current_period.closes_on if r[1].current_period and r[1].current_period.closes_on else far),
                             -r[0].score))
    return rows, saved


@router.get("/recommendations")
def recommendations(include_all: bool = False, user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows, saved = _ranked(db, user, include_all)
    return {"items": [card(s, m, s.id in saved) for m, s in rows]}


@router.get("/dashboard")
def dashboard(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows, saved = _ranked(db, user)
    today = date.today()
    good = [(m, s) for m, s in rows if m.result in (MatchResult.QUALIFIED, MatchResult.LIKELY_QUALIFIED)]
    open_ = [s for _, s in rows if s.status in (S.OPEN, S.CLOSING_SOON)]
    upcoming = [s for _, s in rows if s.status == S.UPCOMING]
    verify = [s for m, s in rows if m.result in (MatchResult.NEEDS_MORE_INFORMATION, MatchResult.UNVERIFIED_REQUIREMENTS)
              or s.status == S.UNVERIFIED]
    deadlines = sorted(
        [s for _, s in rows if s.current_period and s.current_period.closes_on
         and today <= s.current_period.closes_on <= today + timedelta(days=45)],
        key=lambda s: s.current_period.closes_on)
    recent = db.scalars(select(Scholarship).where(*visible_filter(), Scholarship.created_at >= utcnow() - timedelta(days=14))
                        .options(*LOAD).order_by(Scholarship.created_at.desc()).limit(6)).all()
    matches = {m.scholarship_id: m for m, _ in rows}
    facts = facts_from_user(user)
    apps = db.scalars(select(Application).where(Application.user_id == user.id)).all()
    counts = {r.value: 0 for r in MatchResult}
    for m, _ in rows:
        counts[m.result.value] += 1
    return {
        "headline": {"total": len(rows), "open": len(open_), "upcoming": len(upcoming), "needsVerification": len(verify),
                     "qualified": len(good)},
        "profileComplete": bool(user.profile and user.profile.education_level and user.profile.province),
        "recommended": [card(s, m, s.id in saved) for m, s in rows[:8]],
        "openNow": [card(s, matches.get(s.id), s.id in saved) for s in open_[:6]],
        "deadlines": [card(s, matches.get(s.id), s.id in saved) for s in deadlines[:6]],
        "recent": [card(s, matches.get(s.id), s.id in saved) for s in recent if not outside_area(s, facts)],
        "matchCounts": counts, "savedCount": len(saved),
        "applications": {st: sum(1 for a in apps if a.status.value == st) for st in {a.status.value for a in apps}},
    }


# ---------- saved ----------
@router.get("/saved")
def saved_list(user: User = Depends(current_user), db: Session = Depends(get_db)):
    ids = list(db.scalars(select(SavedScholarship.scholarship_id).where(SavedScholarship.user_id == user.id)
                          .order_by(SavedScholarship.created_at.desc())))
    items = {s.id: s for s in db.scalars(select(Scholarship).where(Scholarship.id.in_(ids)).options(*LOAD))}
    matches = {m.scholarship_id: m for m in db.scalars(select(StudentMatch).where(StudentMatch.user_id == user.id, StudentMatch.scholarship_id.in_(ids)))}
    return {"items": [card(items[i], matches.get(i), True) for i in ids if i in items]}


@router.post("/saved/{scholarship_id}")
def save(scholarship_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if not db.get(Scholarship, scholarship_id):
        raise HTTPException(404, "Scholarship not found")
    if not db.get(SavedScholarship, (user.id, scholarship_id)):
        db.add(SavedScholarship(user_id=user.id, scholarship_id=scholarship_id))
        db.commit()
    return {"saved": True}


@router.delete("/saved/{scholarship_id}")
def unsave(scholarship_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    row = db.get(SavedScholarship, (user.id, scholarship_id))
    if row:
        db.delete(row)
        db.commit()
    return {"saved": False}


# ---------- applications ----------
def _own_app(db: Session, user: User, app_id: int) -> Application:
    a = db.get(Application, app_id)
    if not a or a.user_id != user.id:
        raise HTTPException(404, "Application not found")
    return a


@router.get("/applications")
def applications(user: User = Depends(current_user), db: Session = Depends(get_db)):
    apps = db.scalars(select(Application).where(Application.user_id == user.id).options(
        selectinload(Application.documents), selectinload(Application.scholarship).selectinload(Scholarship.periods),
        selectinload(Application.scholarship).selectinload(Scholarship.provider),
        selectinload(Application.scholarship).selectinload(Scholarship.criteria),
        selectinload(Application.scholarship).selectinload(Scholarship.benefits)).order_by(Application.updated_at.desc())).all()
    return {"items": [application_out(a) | {"scholarship": card(a.scholarship)} for a in apps]}


@router.post("/applications")
def start_application(body: ApplicationIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = db.get(Scholarship, body.scholarship_id)
    if not s:
        raise HTTPException(404, "Scholarship not found")
    a = db.scalar(select(Application).where(Application.user_id == user.id, Application.scholarship_id == s.id))
    if not a:
        a = Application(user_id=user.id, scholarship_id=s.id,
                        documents=[ApplicationDocument(name=r.name, requirement_id=r.id) for r in s.requirements])
        db.add(a)
        if not db.get(SavedScholarship, (user.id, s.id)):
            db.add(SavedScholarship(user_id=user.id, scholarship_id=s.id))
        db.commit()
        db.refresh(a)
    return application_out(a)


@router.patch("/applications/{app_id}")
def update_application(app_id: int, body: ApplicationPatch, user: User = Depends(current_user), db: Session = Depends(get_db)):
    a = _own_app(db, user, app_id)
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(a, k, v)
    if body.status and body.status.value == "SUBMITTED" and not a.submitted_at:
        a.submitted_at = date.today()
    db.commit()
    return application_out(a)


@router.delete("/applications/{app_id}")
def delete_application(app_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    db.delete(_own_app(db, user, app_id))
    db.commit()
    return {"ok": True}


@router.post("/applications/{app_id}/documents")
def add_document(app_id: int, body: DocumentIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    a = _own_app(db, user, app_id)
    a.documents.append(ApplicationDocument(name=body.name))
    db.commit()
    return application_out(a)


@router.patch("/applications/{app_id}/documents/{doc_id}")
def toggle_document(app_id: int, doc_id: int, body: DocumentPatch, user: User = Depends(current_user), db: Session = Depends(get_db)):
    a = _own_app(db, user, app_id)
    d = next((d for d in a.documents if d.id == doc_id), None)
    if not d:
        raise HTTPException(404, "Document not found")
    d.is_ready = body.is_ready
    db.commit()
    return application_out(a)
