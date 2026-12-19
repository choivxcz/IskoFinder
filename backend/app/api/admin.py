"""Administration & verification: sources, discovery monitoring, verification queue, corrections, merges, analytics."""
import json
from collections import Counter
from datetime import timedelta

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from ..db import SessionLocal, get_db
from ..ml import duplicates as dupe_model
from ..models import (
    AnnouncementExtraction, AnnouncementState, Application, ApplicationPeriod, AuditLog, Benefit, BenefitKind,
    CriterionKind, DiscoveredAnnouncement, DiscoveryJob, EligibilityCriterion, JobStatus, MatchResult, Provenance,
    ProviderType, Requirement, Role, SavedScholarship, Scholarship, ScholarshipStatus as S, Source, SourceKind,
    StatusHistory, StudentMatch, StudentProfile, User, Verification, VerificationStatus as V, utcnow,
)
from ..ph_geo import REGIONS
from ..schemas import ManualAnnouncement, ScholarshipPatch, SourceIn, SourcePatch, UserPatch, VerifyIn
from ..security import admin_only, audit, staff
from ..serializers import detail, job_out, source_out, user_out
from ..services.connectors import FetchedItem
from ..services.dedupe import is_duplicate, jaccard, tokens
from ..services.pipeline import completeness, daily_maintenance, ingest, refresh_status, rematch_scholarship, run_source

router = APIRouter(prefix="/admin", tags=["admin"])
FULL = (selectinload(Scholarship.criteria), selectinload(Scholarship.benefits), selectinload(Scholarship.periods),
        selectinload(Scholarship.provider), selectinload(Scholarship.requirements), selectinload(Scholarship.source))


# ---------- analytics ----------
@router.get("/overview")
def overview(user: User = Depends(staff), db: Session = Depends(get_db)):
    live = (Scholarship.archived_at.is_(None), Scholarship.duplicate_of_id.is_(None))
    items = db.scalars(select(Scholarship).where(*live).options(selectinload(Scholarship.criteria), selectinload(Scholarship.provider),
                                                                selectinload(Scholarship.benefits))).all()
    visible = [s for s in items if s.verification_status in (V.VERIFIED, V.PENDING)]
    by_prov, by_level, by_provider, by_course, by_benefit = Counter(), Counter(), Counter(), Counter(), Counter()
    for s in visible:
        provs = {c.value for c in s.criteria if c.kind == CriterionKind.PROVINCE}
        regs = {c.value for c in s.criteria if c.kind == CriterionKind.REGION}
        for p in provs:
            by_prov[p] += 1
        if not provs and not regs:
            by_prov["Nationwide"] += 1
        for r in regs:
            by_prov[f"{REGIONS.get(r, (r,))[0]} (region)"] += 1
        for c in s.criteria:
            if c.kind == CriterionKind.EDUCATION_LEVEL:
                by_level[c.value] += 1
            elif c.kind == CriterionKind.COURSE:
                by_course[c.value] += 1
        by_provider[s.provider.name if s.provider else "Unknown"] += 1
        for b in {b.kind.value for b in s.benefits}:
            by_benefit[b] += 1
    since = utcnow() - timedelta(days=30)
    jobs = db.scalars(select(DiscoveryJob).where(DiscoveryJob.started_at >= since)).all()
    anns = db.execute(select(DiscoveredAnnouncement.state, func.count()).where(DiscoveredAnnouncement.fetched_at >= since)
                      .group_by(DiscoveredAnnouncement.state)).all()
    ann_counts = {k.value: v for k, v in anns}
    attempted = sum(v for k, v in ann_counts.items() if k != AnnouncementState.NOT_SCHOLARSHIP.value)
    ok = ann_counts.get("EXTRACTED", 0) + ann_counts.get("DUPLICATE", 0)
    daily = Counter(s.created_at.date().isoformat() for s in items if s.created_at >= since)
    match_counts = dict(db.execute(select(StudentMatch.result, func.count()).group_by(StudentMatch.result)).all())
    sources = db.scalars(select(Source).where(Source.deleted_at.is_(None))).all()
    return {
        "totals": {"discovered": len(items), "visible": len(visible),
                   **{k.value: sum(1 for s in visible if s.status == k) for k in S},
                   "pendingVerification": sum(1 for s in items if s.verification_status == V.PENDING),
                   "flagged": sum(1 for s in items if s.verification_status == V.FLAGGED),
                   "withConflicts": sum(1 for s in items if s.conflicts),
                   "students": db.scalar(select(func.count()).select_from(StudentProfile)),
                   "demo": sum(1 for s in items if s.is_demo)},
        "byProvince": by_prov.most_common(15), "byLevel": by_level.most_common(), "byProvider": by_provider.most_common(10),
        "byCourse": by_course.most_common(10), "byBenefit": by_benefit.most_common(),
        "byCategory": Counter(s.category.value for s in visible).most_common(),
        "discoveredDaily": sorted(daily.items()),
        "discovery": {"jobs30d": len(jobs), "failedJobs30d": sum(1 for j in jobs if j.status == JobStatus.FAILED),
                      "announcements30d": sum(ann_counts.values()), "announcementStates": ann_counts,
                      "extractionSuccessRate": round(ok / attempted, 3) if attempted else None,
                      "duplicates30d": sum(j.duplicates for j in jobs),
                      "lastSuccessfulScan": max((s.last_success_at for s in sources if s.last_success_at), default=None),
                      "nextScheduledScan": min((s.next_scan_at for s in sources if s.enabled and s.next_scan_at and s.kind != SourceKind.MANUAL), default=None),
                      "sourcesEnabled": sum(1 for s in sources if s.enabled), "sourcesFailing": sum(1 for s in sources if s.consecutive_failures)},
        "matching": {k.value: match_counts.get(k, 0) for k in MatchResult},
    }


# ---------- sources ----------
@router.get("/sources")
def list_sources(user: User = Depends(staff), db: Session = Depends(get_db)):
    return {"items": [source_out(s) for s in db.scalars(select(Source).where(Source.deleted_at.is_(None)).order_by(Source.name))]}


@router.post("/sources")
def create_source(body: SourceIn, request: Request, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    s = Source(**body.model_dump(), next_scan_at=utcnow())
    db.add(s)
    db.flush()
    audit(db, user, "SOURCE_CREATE", "source", s.id, {"name": s.name, "kind": s.kind.value}, request)
    db.commit()
    return source_out(s)


@router.patch("/sources/{sid}")
def update_source(sid: int, body: SourcePatch, request: Request, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    s = db.get(Source, sid)
    if not s or s.deleted_at:
        raise HTTPException(404, "Source not found")
    changes = body.model_dump(exclude_unset=True)
    for k, v in changes.items():
        setattr(s, k, v)
    audit(db, user, "SOURCE_UPDATE", "source", sid, {"fields": sorted(changes)}, request)
    db.commit()
    return source_out(s)


@router.delete("/sources/{sid}")
def delete_source(sid: int, request: Request, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    s = db.get(Source, sid)
    if not s:
        raise HTTPException(404, "Source not found")
    s.deleted_at, s.enabled = utcnow(), False
    audit(db, user, "SOURCE_DELETE", "source", sid, request=request)
    db.commit()
    return {"ok": True}


def _run_bg(sid: int):
    with SessionLocal() as db:
        run_source(db, sid, "MANUAL")


@router.post("/sources/{sid}/run")
def run_now(sid: int, bg: BackgroundTasks, request: Request, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    s = db.get(Source, sid)
    if not s or s.deleted_at:
        raise HTTPException(404, "Source not found")
    if s.kind == SourceKind.MANUAL:
        raise HTTPException(400, "Manual sources receive announcements through submission")
    audit(db, user, "SOURCE_RUN", "source", sid, request=request)
    db.commit()
    bg.add_task(_run_bg, sid)
    return {"queued": True}


@router.get("/jobs")
def jobs(source_id: int | None = None, user: User = Depends(staff), db: Session = Depends(get_db)):
    stmt = select(DiscoveryJob).options(selectinload(DiscoveryJob.source)).order_by(DiscoveryJob.id.desc()).limit(100)
    if source_id:
        stmt = stmt.where(DiscoveryJob.source_id == source_id)
    return {"items": [job_out(j) for j in db.scalars(stmt)]}


@router.get("/announcements")
def announcements(state: AnnouncementState | None = None, user: User = Depends(staff), db: Session = Depends(get_db)):
    stmt = select(DiscoveredAnnouncement).options(selectinload(DiscoveredAnnouncement.source)).order_by(DiscoveredAnnouncement.id.desc()).limit(100)
    if state:
        stmt = stmt.where(DiscoveredAnnouncement.state == state)
    return {"items": [{"id": a.id, "url": a.url, "title": a.title, "state": a.state.value, "reason": a.classification_reason,
                       "error": a.error, "scholarshipId": a.scholarship_id, "source": a.source.name if a.source else None,
                       "fetchedAt": a.fetched_at.isoformat(), "excerpt": a.content_text[:280]} for a in db.scalars(stmt)]}


@router.post("/announcements")
def submit_announcement(body: ManualAnnouncement, request: Request, user: User = Depends(staff), db: Session = Depends(get_db)):
    """Manual/admin-submitted announcements go through exactly the same pipeline as discovered ones."""
    source = db.get(Source, body.source_id) if body.source_id else db.scalar(
        select(Source).where(Source.kind == SourceKind.MANUAL, Source.deleted_at.is_(None)))
    if not source:
        source = Source(name="Staff submissions", kind=SourceKind.MANUAL, category=ProviderType.OTHER, enabled=True)
        db.add(source)
        db.flush()
    outcome, s = ingest(db, FetchedItem(url=body.url, title=body.title, text=body.text, published_at=body.published_on), source, None)
    audit(db, user, "ANNOUNCEMENT_SUBMIT", "scholarship", s.id if s else None, {"outcome": outcome}, request)
    db.commit()
    return {"outcome": outcome, "scholarshipId": s.id if s else None}


# ---------- verification & editing ----------
@router.get("/scholarships")
def admin_list(verification: V | None = None, q: str | None = None, conflicts_only: bool = False,
               user: User = Depends(staff), db: Session = Depends(get_db)):
    stmt = select(Scholarship).where(Scholarship.archived_at.is_(None), Scholarship.duplicate_of_id.is_(None)).options(
        selectinload(Scholarship.provider), selectinload(Scholarship.periods), selectinload(Scholarship.source)).order_by(Scholarship.id.desc())
    if verification:
        stmt = stmt.where(Scholarship.verification_status == verification)
    if q:
        stmt = stmt.where(Scholarship.title.ilike(f"%{q}%"))
    rows = [s for s in db.scalars(stmt.limit(500)) if not conflicts_only or s.conflicts]
    return {"items": [{"id": s.id, "title": s.title, "provider": s.provider.name if s.provider else None, "status": s.status.value,
                       "verification": s.verification_status.value, "completeness": s.completeness, "conflicts": s.conflicts,
                       "closesOn": s.current_period.closes_on.isoformat() if s.current_period and s.current_period.closes_on else None,
                       "source": s.source.name if s.source else None, "isDemo": s.is_demo, "isLead": s.is_lead,
                       "createdAt": s.created_at.isoformat()} for s in rows]}


@router.get("/scholarships/{sid}")
def admin_detail(sid: int, user: User = Depends(staff), db: Session = Depends(get_db)):
    s = db.scalar(select(Scholarship).where(Scholarship.id == sid).options(*FULL))
    if not s:
        raise HTTPException(404, "Not found")
    anns = db.scalars(select(DiscoveredAnnouncement).where(DiscoveredAnnouncement.scholarship_id == sid)
                      .options(selectinload(DiscoveredAnnouncement.source)).order_by(DiscoveredAnnouncement.id.desc())).all()
    exts = {e.announcement_id: e for e in db.scalars(select(AnnouncementExtraction).where(
        AnnouncementExtraction.announcement_id.in_([a.id for a in anns])))}
    others = db.scalars(select(Scholarship).where(Scholarship.id != sid, Scholarship.archived_at.is_(None),
                                                  Scholarship.duplicate_of_id.is_(None)).options(selectinload(Scholarship.provider))).all()
    t = tokens(s.title)
    dups = sorted(((jaccard(t, tokens(o.title)), o) for o in others), key=lambda x: -x[0])[:5]
    out = detail(s, staff=True)
    out.update({
        "verificationHistory": [{"action": v.action, "notes": v.notes, "changes": v.changes, "at": v.created_at.isoformat(),
                                 "reviewer": v.reviewer.full_name if v.reviewer else "System"}
                                for v in db.scalars(select(Verification).where(Verification.scholarship_id == sid)
                                                    .options(selectinload(Verification.reviewer)).order_by(Verification.id.desc()))],
        "statusHistory": [{"from": h.from_status, "to": h.to_status, "reason": h.reason, "at": h.created_at.isoformat()}
                          for h in db.scalars(select(StatusHistory).where(StatusHistory.scholarship_id == sid).order_by(StatusHistory.id.desc()))],
        "announcements": [{"id": a.id, "url": a.url, "title": a.title, "source": a.source.name if a.source else None,
                           "fetchedAt": a.fetched_at.isoformat(), "text": a.content_text[:20000], "state": a.state.value,
                           "extraction": {"method": exts[a.id].method, "model": exts[a.id].model, "payload": exts[a.id].payload}
                           if a.id in exts else None} for a in anns],
        "possibleDuplicates": [{"id": o.id, "title": o.title, "provider": o.provider.name if o.provider else None,
                                "similarity": round(sc, 2),
                                "flagged": is_duplicate(s.title, s.provider.name if s.provider else None, None,
                                                        o.title, o.provider.name if o.provider else None, None)[0]}
                               for sc, o in dups if sc >= 0.3],
    })
    return out


def _get(db: Session, sid: int) -> Scholarship:
    s = db.scalar(select(Scholarship).where(Scholarship.id == sid).options(*FULL))
    if not s:
        raise HTTPException(404, "Not found")
    return s


@router.post("/scholarships/{sid}/verify")
def verify(sid: int, body: VerifyIn, request: Request, user: User = Depends(staff), db: Session = Depends(get_db)):
    s = _get(db, sid)
    if body.action == "APPROVE" and s.conflicts:
        raise HTTPException(409, "Resolve the conflicting information (edit, then clear conflicts) before approving")
    s.verification_status = {"APPROVE": V.VERIFIED, "REJECT": V.REJECTED, "FLAG": V.FLAGGED, "REOPEN": V.PENDING}[body.action]
    if body.action == "APPROVE":
        s.last_verified_at = utcnow()
    db.add(Verification(scholarship_id=sid, reviewer_id=user.id, action=body.action, notes=body.notes))
    refresh_status(db, s, actor_id=user.id)
    rematch_scholarship(db, s, notify_new=body.action == "APPROVE")
    audit(db, user, f"SCHOLARSHIP_{body.action}", "scholarship", sid, {"notes": body.notes}, request)
    db.commit()
    return {"verification": s.verification_status.value, "status": s.status.value}


@router.patch("/scholarships/{sid}")
def edit(sid: int, body: ScholarshipPatch, request: Request, user: User = Depends(staff), db: Session = Depends(get_db)):
    s = _get(db, sid)
    data = body.model_dump(exclude_unset=True)
    changes: dict = {}
    for f in ("title", "description", "scope", "slots", "duration", "renewal_conditions", "application_method",
              "application_instructions", "application_url", "is_fully_funded", "has_application_fee", "is_renewal_only"):
        if f in data and getattr(s, f) != data[f]:
            changes[f] = {"from": getattr(s, f), "to": data[f]}
            setattr(s, f, data[f])
            s.field_provenance = {**s.field_provenance, f: {"provenance": "VERIFIED", "evidence": None}}
    if {"opens_on", "closes_on", "academic_year"} & data.keys():
        p = s.current_period
        if not p:
            p = ApplicationPeriod(is_current=True)
            s.periods.append(p)
        for f in ("opens_on", "closes_on", "academic_year"):
            if f in data:
                changes[f] = {"from": str(getattr(p, f)), "to": str(data[f])}
                setattr(p, f, data[f])
        p.provenance = Provenance.VERIFIED
    if "status_override" in data or body.clear_status_override:
        s.status_override = None if body.clear_status_override else data["status_override"]
        changes["status_override"] = str(s.status_override)
    if body.clear_conflicts:
        changes["conflicts_cleared"] = s.conflicts
        s.conflicts = []
    if body.criteria is not None:
        try:
            s.criteria = [EligibilityCriterion(kind=CriterionKind(c.kind), value=c.value, numeric_value=c.numeric_value,
                                               description=c.description, provenance=Provenance.VERIFIED) for c in body.criteria]
        except ValueError as e:
            raise HTTPException(422, f"Invalid criterion kind: {e}")
        changes["criteria"] = len(body.criteria)
    if body.benefits is not None:
        try:
            s.benefits = [Benefit(kind=BenefitKind(b.kind), amount=b.amount, period=b.period, description=b.description,
                                  provenance=Provenance.VERIFIED) for b in body.benefits]
        except ValueError as e:
            raise HTTPException(422, f"Invalid benefit kind: {e}")
        changes["benefits"] = len(body.benefits)
    if body.requirements is not None:
        s.requirements = [Requirement(name=r[:300], sort=i, provenance=Provenance.VERIFIED) for i, r in enumerate(body.requirements)]
        changes["requirements"] = len(body.requirements)
    db.flush()
    s.completeness = completeness(s)
    refresh_status(db, s, actor_id=user.id)
    db.add(Verification(scholarship_id=sid, reviewer_id=user.id, action="CORRECT", notes=body.notes, changes=_jsonable(changes)))
    rematch_scholarship(db, s, notify_new=False)
    audit(db, user, "SCHOLARSHIP_EDIT", "scholarship", sid, {"fields": sorted(changes)}, request)
    db.commit()
    return detail(_get(db, sid), staff=True)


def _jsonable(d: dict) -> dict:
    return json.loads(json.dumps(d, default=str))


@router.post("/scholarships/{sid}/merge/{target_id}")
def merge(sid: int, target_id: int, request: Request, user: User = Depends(staff), db: Session = Depends(get_db)):
    """Merge duplicate `sid` into `target_id`: saves/applications move, the duplicate stops being listed."""
    if sid == target_id:
        raise HTTPException(400, "Cannot merge a record into itself")
    dup, target = _get(db, sid), _get(db, target_id)
    if target.duplicate_of_id:
        raise HTTPException(400, "Target is itself merged into another record")
    for row in db.scalars(select(SavedScholarship).where(SavedScholarship.scholarship_id == sid)).all():
        if not db.get(SavedScholarship, (row.user_id, target_id)):
            db.add(SavedScholarship(user_id=row.user_id, scholarship_id=target_id))
        db.delete(row)
    for a in db.scalars(select(Application).where(Application.scholarship_id == sid)).all():
        if not db.scalar(select(Application.id).where(Application.user_id == a.user_id, Application.scholarship_id == target_id)):
            a.scholarship_id = target_id
    db.query(StudentMatch).filter_by(scholarship_id=sid).delete()
    for a in db.scalars(select(DiscoveredAnnouncement).where(DiscoveredAnnouncement.scholarship_id == sid)):
        a.scholarship_id = target_id
    dup.duplicate_of_id = target_id
    db.add(Verification(scholarship_id=sid, reviewer_id=user.id, action="MERGE", notes=f"Merged into #{target_id}"))
    db.add(Verification(scholarship_id=target_id, reviewer_id=user.id, action="MERGE", notes=f"Absorbed duplicate #{sid}"))
    audit(db, user, "SCHOLARSHIP_MERGE", "scholarship", sid, {"into": target_id}, request)
    db.commit()
    return {"ok": True}


NOT_DUPLICATE = "SCHOLARSHIP_NOT_DUPLICATE"


@router.get("/duplicates")
def possible_duplicates(user: User = Depends(staff), db: Session = Depends(get_db)):
    """Pairs of live records the built-in duplicate model thinks are the same program. Staff decide."""
    rows = db.scalars(select(Scholarship).where(Scholarship.archived_at.is_(None), Scholarship.duplicate_of_id.is_(None))
                      .options(selectinload(Scholarship.provider))).all()
    recs = [{"id": s.id, "title": s.title, "provider": s.provider.name if s.provider else "",
             "url": s.announcement_url or s.application_url or "", "status": s.status.value,
             "verification": s.verification_status.value} for s in rows]
    dismissed = {frozenset((r.entity_id, (r.details or {}).get("other"))) for r in
                 db.scalars(select(AuditLog).where(AuditLog.action == NOT_DUPLICATE)).all()}
    return {"model": dupe_model.load() is not None, "threshold": dupe_model.THRESHOLD,
            "pairs": dupe_model.find_pairs(recs, dismissed)}


@router.post("/duplicates/{a}/{b}/dismiss")
def dismiss_duplicate(a: int, b: int, request: Request, user: User = Depends(staff), db: Session = Depends(get_db)):
    """Staff say these two are different programs; the pair stops being suggested."""
    if a == b:
        raise HTTPException(400, "Pick two different records")
    _get(db, a), _get(db, b)
    audit(db, user, NOT_DUPLICATE, "scholarship", a, {"other": b}, request)
    db.commit()
    return {"ok": True}


@router.post("/scholarships/{sid}/archive")
def archive(sid: int, request: Request, user: User = Depends(staff), db: Session = Depends(get_db)):
    s = _get(db, sid)
    s.archived_at = utcnow()
    db.query(StudentMatch).filter_by(scholarship_id=sid).delete()
    db.add(Verification(scholarship_id=sid, reviewer_id=user.id, action="ARCHIVE"))
    audit(db, user, "SCHOLARSHIP_ARCHIVE", "scholarship", sid, request=request)
    db.commit()
    return {"ok": True}


# ---------- users & audit ----------
@router.get("/users")
def users(q: str | None = Query(None, max_length=100), user: User = Depends(admin_only), db: Session = Depends(get_db)):
    stmt = select(User).where(User.deleted_at.is_(None)).options(selectinload(User.profile)).order_by(User.id.desc()).limit(300)
    if q:
        stmt = stmt.where(User.email.ilike(f"%{q}%") | User.full_name.ilike(f"%{q}%"))
    return {"items": [user_out(u) for u in db.scalars(stmt)]}


@router.patch("/users/{uid}")
def update_user(uid: int, body: UserPatch, request: Request, user: User = Depends(admin_only), db: Session = Depends(get_db)):
    u = db.get(User, uid)
    if not u:
        raise HTTPException(404, "User not found")
    if u.id == user.id and (body.role not in (None, "ADMIN") or body.is_active is False):
        raise HTTPException(400, "You cannot demote or deactivate yourself")
    if body.role:
        u.role = Role(body.role)
    if body.is_active is not None:
        u.is_active = body.is_active
    if body.reset_two_factor:  # a lost phone: the user sets two-step sign-in up again at their next sign-in
        u.totp_secret, u.totp_enabled, u.totp_last_step, u.backup_codes = None, False, None, None
    u.token_version = (u.token_version or 0) + 1  # a changed role or a deactivation takes effect on every open session
    audit(db, user, "USER_UPDATE", "user", uid, body.model_dump(exclude_none=True), request)
    db.commit()
    return user_out(u)


@router.get("/audit")
def audit_logs(user: User = Depends(admin_only), db: Session = Depends(get_db)):
    rows = db.scalars(select(AuditLog).order_by(AuditLog.id.desc()).limit(300)).all()
    names = {u.id: u.email for u in db.scalars(select(User).where(User.id.in_({r.actor_id for r in rows if r.actor_id})))}
    return {"items": [{"id": r.id, "actor": names.get(r.actor_id, "system"), "action": r.action, "entityType": r.entity_type,
                       "entityId": r.entity_id, "details": r.details, "ip": r.ip, "at": r.created_at.isoformat()} for r in rows]}


@router.post("/maintenance/run")
def maintenance(user: User = Depends(admin_only), db: Session = Depends(get_db)):
    return daily_maintenance(db)
