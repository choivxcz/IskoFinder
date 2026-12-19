"""Discovery pipeline: fetch -> classify -> extract -> ground -> normalize -> dedupe -> classify status
-> completeness/verification -> persist -> match -> notify. Idempotent per announcement content hash."""
from __future__ import annotations

import hashlib
import logging
import re
from datetime import date, datetime, timedelta, timezone
from urllib.parse import urlsplit

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from ..models import (
    AnnouncementExtraction, AnnouncementState as AS, ApplicationPeriod, Benefit, BenefitKind, CriterionKind as K,
    DiscoveredAnnouncement, DiscoveryJob, EduLevel, EligibilityCriterion, JobStatus, MatchResult, Provenance,
    Provider, ProviderType, Requirement, SavedScholarship, Scholarship, ScholarshipStatus as S, Source, SourceKind,
    StatusHistory, StudentMatch, StudentProfile, User, Verification, VerificationStatus as V, utcnow,
)
from ..config import get_settings
from ..ph_geo import canonical_lgu, norm
from . import status as status_engine
from .connectors import NO_FETCH, ConnectorUnavailable, FetchedItem, _client, _page_item, fetch_source
from .dedupe import canonical_url, fingerprint, is_duplicate, tokens
from ..ml import page_classifier
from .extraction import Extracted, _today, extract_heuristic, extract_llm, ground, normalize_geo, parse_iso, _KEYWORDS
from .llm import LLMError, LLMQuotaError, get_llm
from .matching import evaluate, facts_from_user, is_verified
from .notify import notify, prefs

log = logging.getLogger(__name__)
NEW_CYCLE_GAP_DAYS = 90


def content_hash(url: str | None, text: str) -> str:
    return hashlib.sha256(f"{canonical_url(url) or ''}\n{norm(text)[:20000]}".encode()).hexdigest()


def visible_filter():
    """Records students may see: not rejected/flagged, not archived, not merged into another record."""
    return (Scholarship.verification_status.in_([V.VERIFIED, V.PENDING]), Scholarship.archived_at.is_(None),
            Scholarship.duplicate_of_id.is_(None))


# ---------------- status ----------------
def refresh_status(db: Session, s: Scholarship, *, today: date | None = None, actor_id: int | None = None) -> bool:
    today = today or date.today()
    p = s.current_period
    new, reason = status_engine.classify(
        today=today, opens_on=p.opens_on if p else None, closes_on=p.closes_on if p else None,
        is_renewal_only=s.is_renewal_only, accepting_explicit=s.field_provenance.get("_accepting_now") is True,
        program_ongoing=s.field_provenance.get("_program_ongoing") is True, conflicts=s.conflicts,
        override=s.status_override, published_on=s.announcement_published_at,
        lead=s.is_lead and s.verification_status != V.VERIFIED,
    )
    changed = new != s.status
    if changed:
        db.add(StatusHistory(scholarship_id=s.id, from_status=s.status.value if s.status else None,
                             to_status=new.value, reason=reason, changed_by=actor_id))
    s.status, s.status_reason = new, reason
    return changed


COMPLETENESS_FIELDS = ("title", "provider", "description", "criteria", "benefits", "requirements", "deadline",
                       "how_to_apply", "announcement_url", "education_level")


def completeness(s: Scholarship) -> float:
    p = s.current_period
    have = {
        "title": bool(s.title), "provider": bool(s.provider_id), "description": bool(s.description),
        "criteria": bool(s.criteria), "benefits": bool(s.benefits), "requirements": bool(s.requirements),
        "deadline": bool(p and p.closes_on), "how_to_apply": bool(s.application_url or s.application_instructions),
        "announcement_url": bool(s.announcement_url),
        "education_level": any(c.kind == K.EDUCATION_LEVEL for c in s.criteria),
    }
    return round(sum(have.values()) / len(have), 2)


# ---------------- normalization ----------------
def _prov(pm: dict, field: str) -> tuple[Provenance, str | None]:
    e = pm.get(field) or {}
    return Provenance(e.get("provenance", "AI_INTERPRETED")), e.get("evidence")


def build_children(ex: Extracted, pm: dict) -> tuple[list[EligibilityCriterion], list[Benefit], list[Requirement]]:
    crit: list[EligibilityCriterion] = []

    def c(kind, field, desc, value=None, num=None):
        pv, evd = _prov(pm, field)
        crit.append(EligibilityCriterion(kind=kind, value=value, numeric_value=num, description=desc, provenance=pv, evidence=evd))

    regions, provinces = normalize_geo(ex)
    for r in regions:
        c(K.REGION, "regions", f"Resident of region {r}", value=r)
    for p in provinces:
        c(K.PROVINCE, "provinces", f"Resident of {p}", value=p)
    for m in ex.municipalities:
        c(K.MUNICIPALITY, "municipalities", f"Resident of {m}", value=m.strip())
    for b in ex.barangays:
        c(K.BARANGAY, "barangays", f"Resident of Barangay {b}", value=b.strip())
    for lv in ex.education_levels:
        c(K.EDUCATION_LEVEL, "education_levels", f"{lv.replace('_', ' ').title()} student", value=lv)
    for co in ex.courses:
        c(K.COURSE, "courses", f"Enrolled in {co}", value=co)
    for y in ex.year_levels:
        c(K.YEAR_LEVEL, "year_levels", f"Year {y}", num=float(y))
    if ex.max_gwa is not None:
        c(K.MAX_GWA, "max_gwa", f"GWA of {ex.max_gwa:.2f} or better", num=ex.max_gwa)
    if ex.min_percent_grade is not None:
        c(K.MIN_PERCENT_GRADE, "min_percent_grade", f"General average of at least {ex.min_percent_grade:.0f}%", num=ex.min_percent_grade)
    if ex.max_monthly_income_php is not None:
        c(K.MAX_INCOME, "max_monthly_income_php", f"Monthly household income up to ₱{ex.max_monthly_income_php:,.0f}", num=ex.max_monthly_income_php)
    if ex.min_age is not None:
        c(K.MIN_AGE, "min_age", f"At least {ex.min_age} years old", num=float(ex.min_age))
    if ex.max_age is not None:
        c(K.MAX_AGE, "max_age", f"At most {ex.max_age} years old", num=float(ex.max_age))
    if ex.citizenship:
        c(K.CITIZENSHIP, "citizenship", f"{ex.citizenship} citizen", value=ex.citizenship)
    for sc in ex.special_categories:
        c(K.SPECIAL_CATEGORY, "special_categories", f"Must be {sc}", value=sc)
    for o in ex.other_eligibility:
        c(K.OTHER, "other_eligibility", o[:500])
    benefits = [Benefit(kind=BenefitKind(b.kind), amount=b.amount_php, period=b.period, description=b.description[:500],
                        provenance=Provenance.EXPLICIT if b.quote else Provenance.AI_INTERPRETED, evidence=b.quote or None)
                for b in ex.benefits]
    rpv, _ = _prov(pm, "required_documents")
    reqs = [Requirement(name=d[:300], sort=i, provenance=rpv) for i, d in enumerate(dict.fromkeys(ex.required_documents))]
    return crit, benefits, reqs


def _provider(db: Session, name: str | None, ptype: str | None, source: Source | None, title: str | None = None) -> Provider | None:
    town, _, prov = ((source.config or {}).get(TOWN_SEARCH) or "").partition("|") if source else ("", "", "")
    if name and title and norm(name) == norm(title):  # a program's own site names the program as its maker:
        name = (f"Provincial Government of {prov}" if town == PROVINCE_WIDE else f"Local Government of {town}, {prov}") \
            if prov else None  # in a place search, it is that local government's
    if source and source.provider and (not name or norm(name) == norm(source.provider.name)):
        return source.provider
    if not name:
        return source.provider if source else None
    name = canonical_lgu(name) or name  # one provider per local government, however a post spells it
    key = norm(name)
    for p in db.scalars(select(Provider)):
        if norm(canonical_lgu(p.name) or p.name) == key:
            return p
    p = Provider(name=name[:200], type=ProviderType(ptype) if ptype else (source.category if source else ProviderType.OTHER))
    db.add(p)
    db.flush()
    return p


def _domain(u: str | None) -> str:
    return (urlsplit(u).hostname or "").removeprefix("www.") if u else ""


def _auto_verify(s: Scholarship) -> str | None:
    """System verification only when the announcement is on the provider's own official domain and clean."""
    pr = s.provider
    if not (pr and pr.is_official and pr.website and s.announcement_url):
        return None
    d1, d2 = _domain(pr.website), _domain(s.announcement_url)
    if d1 and (d2 == d1 or d2.endswith("." + d1)) and not s.conflicts and s.completeness >= 0.7:
        return f"Published on the provider's official domain ({d2}) with complete, non-conflicting details"
    return None


def upsert_scholarship(db: Session, ex: Extracted, pm: dict, ann: DiscoveredAnnouncement, source: Source | None,
                       *, is_demo: bool = False) -> tuple[Scholarship, bool]:
    title = ex.title or (ann.title or "Untitled scholarship")
    provider = _provider(db, ex.provider_name, ex.provider_type, source, title)
    fp = fingerprint(title, provider.name if provider else None)
    opens, closes = parse_iso(ex.opens_on), parse_iso(ex.closes_on)
    published = parse_iso(ex.published_on) or ann.published_at

    existing = None
    candidates = db.scalars(select(Scholarship).options(selectinload(Scholarship.periods)).where(
        Scholarship.archived_at.is_(None), Scholarship.duplicate_of_id.is_(None),
        or_(Scholarship.fingerprint == fp, Scholarship.provider_id == (provider.id if provider else -1),
            Scholarship.announcement_url == ann.url))).all()
    for cand in candidates:
        dup, why = is_duplicate(title, provider.name if provider else None, ann.url,
                                cand.title, cand.provider.name if cand.provider else None, cand.announcement_url)
        if dup:
            existing = cand
            log.info("duplicate of #%s (%s)", cand.id, why)
            break

    crit, benefits, reqs = build_children(ex, pm)
    extra_prov = {"_accepting_now": ex.accepting_now_explicit, "_program_ongoing": ex.program_ongoing}
    conflicts = [f"Announcement also states deadline {d}" for d in ex.other_deadlines_mentioned]

    if existing is None:
        s = Scholarship(
            title=title[:300], provider=provider, category=provider.type if provider else ProviderType.OTHER,
            description=ex.description, scope=ex.scope, slots=ex.slots, duration=ex.duration,
            renewal_conditions=ex.renewal_conditions, application_method=ex.application_method,
            application_instructions=ex.application_instructions, application_url=ex.application_url,
            announcement_url=ann.url, source=source, announcement_published_at=published,
            is_renewal_only=ex.is_renewal_only, is_fully_funded=ex.is_fully_funded,
            has_application_fee=ex.has_application_fee, fingerprint=fp, is_demo=is_demo,
            field_provenance={**pm, **extra_prov}, conflicts=conflicts, criteria=crit, benefits=benefits, requirements=reqs,
            periods=[ApplicationPeriod(academic_year=ex.academic_year, opens_on=opens, closes_on=closes, is_current=True,
                                       provenance=_prov(pm, "closes_on")[0], evidence=_prov(pm, "closes_on")[1])]
            if (opens or closes or ex.academic_year) else [],
        )
        db.add(s)
        db.flush()
        created = True
    else:
        s, created = existing, False
        cur = s.current_period
        new_cycle = bool(closes and cur and cur.closes_on and (closes - cur.closes_on).days > NEW_CYCLE_GAP_DAYS)
        if new_cycle or not s.periods or (cur and not cur.closes_on and not cur.opens_on):
            # Newer cycle (or first dated announcement): latest announcement becomes authoritative.
            for p in s.periods:
                p.is_current = False
            if opens or closes or ex.academic_year:
                s.periods.append(ApplicationPeriod(academic_year=ex.academic_year, opens_on=opens, closes_on=closes,
                                                   is_current=True, provenance=_prov(pm, "closes_on")[0],
                                                   evidence=_prov(pm, "closes_on")[1]))
            old_reqs = {norm(r.name) for r in s.requirements}
            if crit:
                s.criteria = crit
            if benefits:
                s.benefits = benefits
            if reqs:
                s.requirements = reqs
            if not new_cycle and source_rank(ann.url, s.is_lead) < source_rank(s.announcement_url, s.is_lead):
                pass  # same cycle: keep the better link (an official page over a social post); ingest() upgrades it when due
            else:
                s.announcement_url = ann.url or s.announcement_url
            s.announcement_published_at = published or s.announcement_published_at
            s.conflicts = conflicts
            s.field_provenance = {**s.field_provenance, **pm, **extra_prov}
            if reqs and old_reqs and old_reqs != {norm(r.name) for r in reqs}:
                for uid in db.scalars(select(SavedScholarship.user_id).where(SavedScholarship.scholarship_id == s.id)):
                    notify(db, uid, "REQUIREMENT_CHANGE", f"Requirements changed: {s.title}",
                           "The required documents for this scholarship were updated in a newer announcement.",
                           scholarship_id=s.id, dedupe_key=f"req:{s.id}:{ann.content_hash[:12]}")
        else:
            # Same cycle from another source: fill gaps, record disagreements instead of overwriting.
            if cur and closes and cur.closes_on and closes != cur.closes_on:
                note = f"{ann.source.name if ann.source else 'Another source'} states deadline {closes}, record has {cur.closes_on}"
                s.conflicts = [*s.conflicts, note]
                s.verification_status = V.PENDING
            if cur and closes and not cur.closes_on:
                cur.closes_on = closes
            if cur and opens and not cur.opens_on:
                cur.opens_on = opens
            for f in ("description", "application_url", "application_instructions", "application_method", "slots",
                      "duration", "renewal_conditions", "scope", "is_fully_funded", "has_application_fee"):
                if f == "application_url" and is_verified(s) and not is_official(ex.application_url, s.provider):
                    continue  # staff approved the record without this link, so their approval must not cover it
                if getattr(s, f) is None and getattr(ex, f, None) is not None:
                    setattr(s, f, getattr(ex, f))
                    if f in pm:
                        s.field_provenance = {**s.field_provenance, f: pm[f]}
            if not s.criteria and crit:
                s.criteria = crit
            if not s.benefits and benefits:
                s.benefits = benefits
            if not s.requirements and reqs:
                s.requirements = reqs
        db.flush()

    db.refresh(s)
    s.completeness = completeness(s)
    if s.verification_status == V.PENDING:
        why = _auto_verify(s)
        if why:
            s.verification_status = V.VERIFIED
            s.last_verified_at = utcnow()
            db.add(Verification(scholarship_id=s.id, action="AUTO_VERIFY", notes=why))
    refresh_status(db, s)
    ann.scholarship_id = s.id
    return s, created


# ---------------- matching ----------------
ACTIONABLE = {S.OPEN, S.CLOSING_SOON, S.UPCOMING, S.ONGOING}


def match_one(db: Session, user: User, s: Scholarship, *, notify_new: bool) -> StudentMatch:
    out = evaluate(facts_from_user(user), s.criteria, scholarship_verified=is_verified(s))
    m = db.scalar(select(StudentMatch).where(StudentMatch.user_id == user.id, StudentMatch.scholarship_id == s.id))
    is_new = m is None
    if is_new:
        m = StudentMatch(user_id=user.id, scholarship_id=s.id, result=out.result, score=out.score, details=out.as_dict())
        db.add(m)
    else:
        m.result, m.score, m.details, m.computed_at = out.result, out.score, out.as_dict(), utcnow()
    if notify_new and s.status in ACTIONABLE and out.result in (MatchResult.QUALIFIED, MatchResult.LIKELY_QUALIFIED):
        notify(db, user.id, "NEW_MATCH", f"New match: {s.title}",
               f"{out.summary} Status: {s.status.value.replace('_', ' ').title()}. {s.status_reason or ''}",
               scholarship_id=s.id, dedupe_key=f"match:{s.id}")
    elif notify_new and s.status in ACTIONABLE and user.profile and user.profile.province and any(
            c.kind == K.PROVINCE and c.value == user.profile.province for c in s.criteria):
        notify(db, user.id, "NEARBY_NEW", f"New in {user.profile.province}: {s.title}",
               "A scholarship for students in your province was just discovered. Check if you qualify.",
               scholarship_id=s.id, dedupe_key=f"nearby:{s.id}")
    return m


def students(db: Session):
    return db.scalars(select(User).join(StudentProfile).where(User.is_active, User.deleted_at.is_(None))
                      .options(selectinload(User.profile), selectinload(User.financial))).all()


def rematch_scholarship(db: Session, s: Scholarship, *, notify_new: bool = True) -> None:
    visible = s.verification_status in (V.VERIFIED, V.PENDING) and not s.archived_at and not s.duplicate_of_id
    for u in students(db):
        if visible:
            match_one(db, u, s, notify_new=notify_new)
        else:
            db.query(StudentMatch).filter_by(user_id=u.id, scholarship_id=s.id).delete()


def rematch_user(db: Session, user: User) -> None:
    for s in db.scalars(select(Scholarship).where(*visible_filter()).options(selectinload(Scholarship.criteria))):
        match_one(db, user, s, notify_new=False)


# ---------------- ingestion ----------------
def ingest(db: Session, item: FetchedItem, source: Source | None, job: DiscoveryJob | None, *,
           is_demo: bool = False, attach_to: Scholarship | None = None) -> tuple[str, Scholarship | None]:
    """Process one fetched item. Returns (outcome, scholarship). Outcomes: SEEN, NOT_SCHOLARSHIP, SKIPPED, CREATED, UPDATED, FAILED."""
    h = content_hash(item.url, item.text)
    old = db.scalar(select(DiscoveredAnnouncement).where(DiscoveredAnnouncement.content_hash == h))
    if old and old.state != AS.FAILED:
        return "SEEN", None
    if old:  # the AI failed on it last time (quota, timeout): try again instead of skipping it forever
        db.delete(old)
        db.flush()
    ann = DiscoveredAnnouncement(source=source, job_id=job.id if job else None, url=item.url, title=item.title,
                                 content_text=item.text, content_hash=h, published_at=item.published_at)
    db.add(ann)
    db.flush()
    if not _KEYWORDS.search(f"{item.title or ''} {item.text}"):  # cheap pre-filter before any AI call
        ann.state, ann.classification_reason = AS.NOT_SCHOLARSHIP, "No scholarship-related keywords"
        return "NOT_SCHOLARSHIP", None
    if why := page_classifier.gate(item.title, item.text):  # our own model: skips clear non-announcements before a paid AI call
        ann.state, ann.classification_reason = AS.NOT_SCHOLARSHIP, why
        return "NOT_SCHOLARSHIP", None
    llm = get_llm()
    if llm:
        db.commit()  # SQLite: never hold the write lock through a minutes-long AI call (it blocks every other write)
    kwargs = dict(title=item.title, text=item.text, url=item.url, published_on=item.published_at,
                  source_name=source.name if source else None)
    try:
        if llm:
            ex = extract_llm(llm, **kwargs)
            method, model = "LLM", llm.model
        else:
            ex = extract_heuristic(**kwargs, provider_hint=source.provider.name if source and source.provider else None)
            method, model = "HEURISTIC", None
    except LLMError as e:
        ann.state, ann.error = AS.FAILED, str(e)
        return ("QUOTA" if isinstance(e, LLMQuotaError) else "FAILED"), None
    db.add(AnnouncementExtraction(announcement_id=ann.id, method=method, model=model, payload=ex.model_dump(mode="json")))
    if not ex.is_scholarship:
        ann.state, ann.classification_reason = AS.NOT_SCHOLARSHIP, ex.classification_reason
        return "NOT_SCHOLARSHIP", None
    ex, pm = ground(ex, f"{item.title or ''}\n{item.text}", item.url)
    st, why = status_engine.classify(today=_today(), opens_on=parse_iso(ex.opens_on), closes_on=parse_iso(ex.closes_on),
                                     is_renewal_only=ex.is_renewal_only, accepting_explicit=ex.accepting_now_explicit,
                                     program_ongoing=ex.program_ongoing, published_on=parse_iso(ex.published_on) or item.published_at)
    # A closed call is kept (shown as Closed with its last dates); a renewal notice is for current scholars only.
    if st == S.RENEWAL and attach_to:  # the program's own page, written for current scholars: a source, not a new call
        ann.scholarship_id, ann.state, ann.classification_reason = attach_to.id, AS.DUPLICATE, f"Program page for current scholars: {why}"
        if source_rank(ann.url, item.lead) > source_rank(attach_to.announcement_url, attach_to.is_lead):
            attach_to.announcement_url = ann.url
        return "UPDATED", attach_to
    if st == S.RENEWAL:
        ann.state, ann.classification_reason = AS.SKIPPED, f"Not an opening: {why}"
        return "SKIPPED", None
    s, created = upsert_scholarship(db, ex, pm, ann, source, is_demo=is_demo)
    if created and item.lead:  # never let a search snippet taint a record built from a real page
        s.is_lead = True
        if s.verification_status == V.VERIFIED:
            s.verification_status = V.PENDING
        refresh_status(db, s)
    elif not created and ann.url and source_rank(ann.url, item.lead) > source_rank(s.announcement_url, s.is_lead) \
            and (s.is_lead or not item.lead):  # a better source (official site, a real page) becomes the record's link
        s.is_lead, s.announcement_url = s.is_lead and item.lead, ann.url
        s.field_provenance = {**s.field_provenance, "_program_ongoing": bool(ex.program_ongoing or s.field_provenance.get("_program_ongoing")),
                              "_accepting_now": ex.accepting_now_explicit or s.field_provenance.get("_accepting_now")}
        refresh_status(db, s)
    ann.state = AS.EXTRACTED if created else AS.DUPLICATE
    ann.classification_reason = ex.classification_reason
    rematch_scholarship(db, s)
    return ("CREATED" if created else "UPDATED"), s


def reprocess_closed_skips(db: Session, limit: int = 10) -> int:
    """Calls skipped only because their deadline had passed (before closed calls were kept) are read again from the
    saved text, so they show as Closed with their last dates. No web search; one AI call each, a few per day."""
    old = db.scalars(select(DiscoveredAnnouncement).where(
        DiscoveredAnnouncement.state == AS.SKIPPED,
        DiscoveredAnnouncement.classification_reason.like("Not an opening: Deadline passed%")).limit(limit)).all()
    for a in old:
        item = FetchedItem(url=a.url, title=a.title, text=a.content_text, published_at=a.published_at,
                           lead=a.content_text.startswith("Web search summary"))
        src = a.source
        db.delete(a)
        db.flush()
        ingest(db, item, src, None)
        db.commit()
    return len(old)


_OFFICIAL_HOST = re.compile(r"(^|\.)(gov|edu)\.ph$", re.I)


def source_rank(url: str | None, lead: bool) -> int:
    """Which link best backs a record: an official .gov.ph/.edu.ph page, then any page we read, then a search preview."""
    parts = urlsplit(url or "")
    host = parts.hostname or ""
    return (4 if _OFFICIAL_HOST.search(host) else 0) + (0 if lead or NO_FETCH.search(host) else 2) \
        + (0 if _UTILITY_PAGE.search(parts.path) else 1)  # a contact or login page says little about the program


_UTILITY_PAGE = re.compile(r"/(contact|about|login|log-in|signin|sign-in|register|privacy|terms|help|faqs?)(-us)?/?$", re.I)
MAX_HOME_READS_PER_SCAN = 2  # free (no search), but each is a page fetch plus one AI read


def read_official_home(db: Session, s: Scholarship, source: Source | None, job: DiscoveryJob | None) -> None:
    """When an official site gave only an inner page (e.g. its contact page), read its front page too: programs like
    Iskolar ng Laguna post their requirements and dates there. The better page then becomes the link."""
    parts = urlsplit(s.announcement_url or "")
    if s.is_lead or not _OFFICIAL_HOST.search(parts.hostname or "") or parts.path in ("", "/"):
        return
    try:
        with _client() as client:
            item = _page_item(f"{parts.scheme}://{parts.netloc}/", client)
    except Exception as e:  # robots.txt, timeout, a down site: keep what we have
        log.info("could not read %s front page: %s", parts.netloc, e)
        return
    ingest(db, item, source, job, attach_to=s)
    db.commit()


# Providers' own sites outside .gov.ph/.edu.ph. Add one only after checking that the provider really runs it.
PROVIDER_SITES = {"sm-foundation.org", "megaworldfoundation.com", "ayalafoundation.org", "mbfoundation.org.ph", "landbank.com",
                  "science-scholarships.ph", "securitybank.com"}


def is_official(url: str | None, provider: Provider | None = None) -> bool:
    """A government or school site, or a site we know the provider runs. Names like "chedscholarship.com" don't count."""
    if not (url or "").lower().startswith(("http://", "https://")):
        return False
    host = _domain(url)
    own = {_domain(provider.website)} - {""} if provider and provider.is_official else set()
    return bool(_OFFICIAL_HOST.search(host)) or any(host == d or host.endswith("." + d) for d in PROVIDER_SITES | own)


def confirmed_apply_url(s: Scholarship) -> str | None:
    """The only link shown to students as the place to apply: an official site, or one on a record staff approved."""
    return s.application_url if is_verified(s) or is_official(s.application_url, s.provider) else None


MAX_CHECKS_PER_SCAN = 3  # each check spends one web search


def corroborate(db: Session, s: Scholarship, source: Source | None, job: DiscoveryJob | None) -> None:
    """A record known only from one search preview is checked before students see it: search its name, take any page
    that names the same program (the best one becomes its link), and hide it for staff review if nothing backs it."""
    want = tokens(s.title)
    q = f'"{s.title}" {s.provider.name if s.provider else ""} scholarship Philippines'
    try:
        found = fetch_source(Source(name="check", kind=SourceKind.WEB_SEARCH, url=q, config={"max_results": 3}))  # 3: keeps a scan inside the 300 s serverless limit
    except ConnectorUnavailable as e:
        log.warning("could not check #%s: %s", s.id, e)
        return
    for it in found:
        have = tokens(it.title, it.text)
        if want and len(want & have) / len(want) >= 0.75:  # only pages about this program, not whatever else the search turns up
            ingest(db, it, source, job)
            db.commit()
    db.refresh(s)
    hide_if_unbacked(db, s)
    db.commit()


def backers(db: Session, s: Scholarship) -> int:
    """How many different posts or pages name this program."""
    return len({canonical_url(u) for u in db.scalars(select(DiscoveredAnnouncement.url).where(
        DiscoveredAnnouncement.scholarship_id == s.id)) if u})


def hide_if_unbacked(db: Session, s: Scholarship) -> None:
    """One search preview that no other post or page repeats is held for staff; several posts naming it stay shown."""
    if s.is_lead and s.verification_status == V.PENDING and backers(db, s) < 2:
        s.verification_status = V.FLAGGED
        db.add(Verification(scholarship_id=s.id, action="AUTO_FLAG",
                            notes="Known only from one search preview that no other page confirms; a staff member must check it"))


def unhide_backed_previews(db: Session) -> int:
    """Undo the stricter rule of Dec 2026 that also hid programs named in several posts (e.g. Iskolar ng Laguna)."""
    n = 0
    for s in db.scalars(select(Scholarship).join(Verification, Verification.scholarship_id == Scholarship.id).where(
            Scholarship.verification_status == V.FLAGGED, Verification.action == "AUTO_FLAG",
            Verification.notes.like("Known only from%search preview%")).distinct()).all():
        last = db.scalars(select(Verification).where(Verification.scholarship_id == s.id)
                          .order_by(Verification.id.desc())).first()
        if last.action == "AUTO_FLAG" and (not s.is_lead or backers(db, s) >= 2):  # never undo a staff decision
            s.verification_status = V.PENDING
            n += 1
    db.commit()
    return n


def run_source(db: Session, source_id: int, trigger: str = "SCHEDULED") -> DiscoveryJob:
    """One discovery job for one source. Commits per item so a late failure keeps earlier work."""
    source = db.get(Source, source_id)
    job = DiscoveryJob(source_id=source_id, trigger=trigger, log=[])
    db.add(job)
    source.last_scan_at = utcnow()
    source.total_scans += 1
    db.commit()
    logs: list[str] = []
    try:
        items = fetch_source(source)
        job.items_fetched = len(items)
        quota_hit = False
        for it in items:
            try:
                outcome, s = ingest(db, it, source, job)
                if outcome == "QUOTA":  # stop spending requests; the rest is picked up by the retry below
                    job.extraction_failures += 1
                    quota_hit = True
                    logs.append("AI quota reached: stopped early, retrying later")
                    db.commit()
                    break
                if outcome != "SEEN":
                    job.announcements_new += 1
                job.not_scholarship += outcome in ("NOT_SCHOLARSHIP", "SKIPPED")  # shortcut: skipped closed posts share this counter
                job.scholarships_created += outcome == "CREATED"
                job.scholarships_updated += outcome == "UPDATED"
                job.duplicates += outcome == "UPDATED"
                job.extraction_failures += outcome == "FAILED"
                if s:
                    logs.append(f"{outcome}: #{s.id} {s.title}")
                db.commit()
            except Exception as e:  # one bad page must not sink the job
                db.rollback()
                job.extraction_failures += 1
                logs.append(f"FAILED {it.url}: {e}")
                log.exception("item failed")
        if not quota_hit and source.kind == SourceKind.WEB_SEARCH:
            def job_leads():
                return db.scalars(select(Scholarship).join(DiscoveredAnnouncement, DiscoveredAnnouncement.scholarship_id == Scholarship.id)
                                  .where(DiscoveredAnnouncement.job_id == job.id, Scholarship.is_lead,
                                         DiscoveredAnnouncement.state == AS.EXTRACTED).distinct()).all()
            checked = job_leads()[:MAX_CHECKS_PER_SCAN]
            for s in checked:
                corroborate(db, s, source, job)
            for s in job_leads():  # over the cap, or new from a check's own results
                if s not in checked:
                    hide_if_unbacked(db, s)
            db.commit()
            touched = db.scalars(select(Scholarship).join(DiscoveredAnnouncement, DiscoveredAnnouncement.scholarship_id == Scholarship.id)
                                 .where(DiscoveredAnnouncement.job_id == job.id).distinct()).all()
            for s in [s for s in touched if not s.is_lead and _UTILITY_PAGE.search(urlsplit(s.announcement_url or "").path)][:MAX_HOME_READS_PER_SCAN]:
                read_official_home(db, s, source, job)
        job.status = JobStatus.PARTIAL if job.extraction_failures else JobStatus.SUCCEEDED
        source.last_success_at, source.consecutive_failures, source.last_error = utcnow(), 0, None
        source.next_scan_at = utcnow() + timedelta(minutes=source.interval_minutes)
        if job.extraction_failures:  # some posts were not read (quota, timeout): come back for them soon
            source.next_scan_at = min(source.next_scan_at, utcnow() + timedelta(hours=1 if quota_hit else 6))
    except (ConnectorUnavailable, PermissionError) as e:
        db.rollback()
        job.status, job.error = JobStatus.FAILED, str(e)
        source.last_error = str(e)
        source.total_failures += 1
        source.consecutive_failures += 1
        source.next_scan_at = utcnow() + timedelta(minutes=source.interval_minutes)  # config issue: no fast retry
    except Exception as e:
        db.rollback()
        job.status, job.error = JobStatus.FAILED, f"{type(e).__name__}: {e}"
        source.last_error = job.error
        source.total_failures += 1
        source.consecutive_failures += 1
        backoff = min(source.interval_minutes, 15 * 2 ** (source.consecutive_failures - 1))
        source.next_scan_at = utcnow() + timedelta(minutes=backoff)
    job.log = logs[-200:]
    job.finished_at = utcnow()
    db.commit()
    return job


TOWN_SEARCH = "town_search"
TOWN_INTERVAL = 365 * 24 * 60  # town searches never repeat on a timer; town_due() decides when Google is asked again


def town_name(municipality: str) -> str:
    return " ".join(municipality.split()).title()


PROVINCE_WIDE = "*"  # the town part of a province search's key: the provincial government's own programs


def town_source(db: Session, municipality: str | None, province: str, *, create: bool = True) -> Source | None:
    """The WEB_SEARCH source for one town, or with no town for the province's own (governor's) programs. Only the place
    is stored, never who asked for it. None when the town cap is reached (protects a free search quota); province
    searches don't count toward it, since there are only 82 provinces."""
    key = f"{town_name(municipality) if municipality else PROVINCE_WIDE}|{province}"
    towns = [s for s in db.scalars(select(Source).where(Source.kind == SourceKind.WEB_SEARCH, Source.deleted_at.is_(None)))
             if (s.config or {}).get(TOWN_SEARCH)]
    src = next((s for s in towns if s.config[TOWN_SEARCH] == key), None)
    y = date.today().year
    # "iskolar": local programs are often named in Filipino (Iskolar ng Bayan, Iskolar sang Iloilo)
    name, query = ((f"Town search: {town_name(municipality)}, {province}", f"Iskolar ng {town_name(municipality)} scholarship {town_name(municipality)} {province} Philippines program application {y}")
                   if municipality else (f"Province search: {province}", f"Iskolar ng {province} scholarship Provincial Government of {province} governor program application {y}"))
    # searched on its own: mixed into the query above, the national "Iskolar ng Bayan" program crowds out the place
    extra = f'"Iskolar ng Bayan ng {town_name(municipality)}" {province}' if municipality else f'"Iskolar ng Bayan ng {province}"'
    if src and create:
        src.url, src.config = query, {**src.config, "extra_query": extra}  # keeps saved searches on the current wording
    capped = municipality and sum(not s.config[TOWN_SEARCH].startswith(PROVINCE_WIDE + "|") for s in towns) >= get_settings().town_search_limit
    if src or not create or capped:
        return src
    src = Source(name=name, kind=SourceKind.WEB_SEARCH, category=ProviderType.LGU, url=query,
                 config={TOWN_SEARCH: key, "max_results": 6, "extra_query": extra}, interval_minutes=TOWN_INTERVAL)
    db.add(src)
    db.flush()
    return src


def town_found(db: Session, src: Source) -> int:
    """Scholarships this town search found that are still worth showing (deadline not passed)."""
    return db.scalar(select(func.count()).select_from(Scholarship).where(  # only ones students can see, so "found 3" means 3 shown
        Scholarship.source_id == src.id, *visible_filter(),
        Scholarship.status.not_in([S.CLOSED, S.SUSPENDED]))) or 0


def town_due(db: Session, src: Source) -> bool:
    """Ask Google again only when the saved results have all expired (or a failed search can be retried)."""
    now = utcnow()
    if not src.last_scan_at:
        return True
    if not src.last_success_at:  # last try failed (quota, network): retry after a day
        return src.last_scan_at < now - timedelta(days=1)
    return not town_found(db, src) and src.last_success_at < now - timedelta(days=get_settings().town_search_retry_days)


def town_state(db: Session, src: Source) -> str:
    """searching: a job is running now. queued: due, waiting for a run (a signed-in request starts it on serverless).
    A job "running" for over 15 minutes was killed mid-way (serverless timeout) and no longer counts."""
    running = db.scalar(select(DiscoveryJob.id).where(DiscoveryJob.source_id == src.id, DiscoveryJob.status == JobStatus.RUNNING,
                                                      DiscoveryJob.started_at > utcnow() - timedelta(minutes=15)))
    if running:
        return "searching"
    if src.enabled and (src.next_scan_at is None or src.next_scan_at <= utcnow()):
        return "queued"
    return "cached" if src.last_success_at else ("failed" if src.last_scan_at else "new")


def run_now_if_serverless(db: Session, src: Source) -> None:
    """Without a background scheduler (Vercel) a queued search would wait for the next cron tick: run it in this request."""
    if get_settings().background_scheduler or not (src.enabled and (src.next_scan_at is None or src.next_scan_at <= utcnow())):
        return
    src.next_scan_at = utcnow() + timedelta(minutes=src.interval_minutes)  # claim it so a cron tick doesn't run it too
    db.commit()
    run_source(db, src.id, "MANUAL")
    db.refresh(src)


def request_town_search(db: Session, municipality: str | None, province: str) -> dict:
    """First request for a town queues one AI web search; later ones reuse what it saved until those deadlines pass."""
    src = town_source(db, municipality, province)
    if not src:
        return {"state": "unavailable", "town": town_name(municipality) if municipality else province, "province": province}
    if town_state(db, src) not in ("searching", "queued") and town_due(db, src):
        src.enabled, src.next_scan_at = True, utcnow()  # the scheduler picks it up within a minute
    db.commit()
    run_now_if_serverless(db, src)
    return town_status(db, src)


def town_status(db: Session, src: Source) -> dict:
    town, prov = src.config[TOWN_SEARCH].split("|")
    return {"state": town_state(db, src), "town": prov if town == PROVINCE_WIDE else town, "province": prov,
            "found": town_found(db, src), "lastSearchedAt": src.last_success_at.isoformat() if src.last_success_at else None,
            "error": src.last_error if not src.last_success_at else None}


NAME_SEARCH = "name_search"


def name_key(query: str) -> str:
    """One saved search per name, however it is typed: "DOST ", "dost" and "Dost" share it."""
    return " ".join(re.sub(r"[^\w .&'-]", " ", query).split()).lower()[:60]


def name_source(db: Session, query: str, *, create: bool = True, max_results: int = 6) -> Source | None:
    """The WEB_SEARCH source for a scholarship, company, agency or organisation name a student searched for and we had
    nothing on. Only the name is stored, never who asked. None when the cap is reached (protects the search quota)."""
    key = name_key(query)
    names = [s for s in db.scalars(select(Source).where(Source.kind == SourceKind.WEB_SEARCH, Source.deleted_at.is_(None)))
             if (s.config or {}).get(NAME_SEARCH)]
    src = next((s for s in names if s.config[NAME_SEARCH] == key), None)
    query = f"{key} scholarship iskolar program Philippines application requirements {date.today().year}"
    if src and create:
        src.url = query
    if src or not create or len(names) >= get_settings().name_search_limit:
        return src
    src = Source(name=f"Name search: {key}", kind=SourceKind.WEB_SEARCH, category=ProviderType.OTHER,
                 url=query,
                 config={NAME_SEARCH: key, "max_results": max_results}, interval_minutes=TOWN_INTERVAL)
    db.add(src)
    db.flush()
    return src


def name_status(db: Session, src: Source) -> dict:
    return {"state": town_state(db, src), "query": src.config[NAME_SEARCH], "found": town_found(db, src),
            "lastSearchedAt": src.last_success_at.isoformat() if src.last_success_at else None,
            "error": src.last_error if not src.last_success_at else None}


def request_name_search(db: Session, query: str) -> dict:
    """Same reuse rules as a town search: one web search per name until what it saved expires."""
    src = name_source(db, query)
    if not src:
        return {"state": "unavailable", "query": name_key(query), "found": 0}
    if town_state(db, src) not in ("searching", "queued") and town_due(db, src):
        src.enabled, src.next_scan_at = True, utcnow()
    db.commit()
    run_now_if_serverless(db, src)
    return name_status(db, src)


# Programs Filipino students commonly look for. Searched ahead of time (same web search a student's miss starts),
# so their results are ready before anyone asks; shown as "Popular searches" on Discover.
COMMON_SEARCHES = [
    "DOST SEI", "CHED", "UniFAST TES", "OWWA", "TESDA", "SM Foundation", "Landbank Gawad Patnubay",
    "Gokongwei Brothers Foundation", "Megaworld Foundation", "Metrobank Foundation", "Aboitiz Foundation",
    "Ayala Foundation", "Security Bank Foundation", "Cebuana Lhuillier", "GSIS",
    # CHED runs several programs whose pages rarely rank for plain "CHED" (the Merit program crowds them out)
    "CHED Tulong Dunong", "CHED TDP", "CHED BPMSP", "UniFAST TDP",
]
COMMON_RESULTS = 10  # popular names get more web results than a one-off student search (6)


def sync_common_searches(db: Session) -> int:
    """Daily: queue each common name once, and again only when everything it found has expired (as for towns)."""
    queued = 0
    for name in COMMON_SEARCHES:
        src = name_source(db, name, max_results=COMMON_RESULTS)
        if not src:
            break  # name-search cap reached
        if (src.config or {}).get("max_results", 0) < COMMON_RESULTS:  # saved before the limit was raised
            src.config = {**src.config, "max_results": COMMON_RESULTS}
        if src.enabled and src.last_scan_at and town_state(db, src) not in ("searching", "queued") and town_due(db, src):
            src.next_scan_at = utcnow()
            queued += 1
        elif not src.last_scan_at:
            queued += 1  # new: next_scan_at is empty, so the next scheduler tick runs it
    db.commit()
    return queued


# Providers' own sites. Most block automated readers or build their pages with JavaScript, so we ask the search
# engine for pages on these domains only: pages we may open are read in full, the rest by the search engine's passages.
OFFICIAL_SEARCHES = [
    ("DOST-SEI", "DOST-SEI scholarship application period deadline", ["sei.dost.gov.ph"]),
    ("CHED and UniFAST", "CHED UniFAST scholarship application deadline", ["ched.gov.ph", "unifast.gov.ph"]),
    ("TESDA", "TESDA scholarship application", ["tesda.gov.ph"]),
    ("OWWA", "OWWA scholarship application deadline", ["owwa.gov.ph"]),
    ("Foundations", "scholarship application deadline", ["sm-foundation.org", "megaworldfoundation.com",
                                                          "ayalafoundation.org", "mbfoundation.org.ph", "landbank.com"]),
]
OFFICIAL_INTERVAL = 7 * 24 * 60  # weekly: 5 searches x 2 Tavily credits


def sync_official_searches(db: Session) -> int:
    """Make sure each official-site search exists, keeping its domains and query current. Returns how many were added."""
    have = {(s.config or {}).get("official"): s for s in db.scalars(select(Source).where(
        Source.kind == SourceKind.WEB_SEARCH, Source.deleted_at.is_(None)))}
    added = 0
    for name, query, domains in OFFICIAL_SEARCHES:
        src = have.get(name)
        if not src:
            src = Source(name=f"Official sites: {name}", kind=SourceKind.WEB_SEARCH, category=ProviderType.OTHER,
                         interval_minutes=OFFICIAL_INTERVAL)
            db.add(src)
            added += 1
        src.url, src.config = query, {**(src.config or {}), "official": name, "include_domains": domains, "max_results": 6}
    db.commit()
    return added


def sync_town_searches(db: Session) -> int:
    """Daily: make sure every student's town has a search, and re-queue only towns whose saved results expired."""
    if not get_settings().town_search_enabled:
        return 0
    towns = db.execute(select(StudentProfile.municipality, StudentProfile.province).where(
        StudentProfile.municipality.is_not(None), StudentProfile.province.is_not(None))).all()
    queued = 0
    for mun, prov in sorted(set(towns)):
        src = town_source(db, mun, prov)
        if not src:
            break  # shortcut: cap reached, remaining towns wait; raise TOWN_SEARCH_LIMIT with a paid quota
        src.interval_minutes = TOWN_INTERVAL
        if src.enabled and town_state(db, src) not in ("searching", "queued") and town_due(db, src):
            src.next_scan_at = utcnow()
            queued += 1
    db.commit()
    return queued


def daily_maintenance(db: Session, today: date | None = None) -> dict:
    """Recompute time-dependent statuses, notify status changes and upcoming deadlines."""
    sync_town_searches(db)
    sync_common_searches(db)
    sync_official_searches(db)
    reprocess_closed_skips(db)
    today = today or date.today()
    changed = 0
    for s in db.scalars(select(Scholarship).where(*visible_filter()).options(selectinload(Scholarship.periods))):
        before = s.status
        if refresh_status(db, s, today=today):
            changed += 1
            watchers = set(db.scalars(select(SavedScholarship.user_id).where(SavedScholarship.scholarship_id == s.id)))
            if s.status in (S.OPEN, S.CLOSING_SOON) and before == S.UPCOMING:
                watchers |= set(db.scalars(select(StudentMatch.user_id).where(
                    StudentMatch.scholarship_id == s.id,
                    StudentMatch.result.in_([MatchResult.QUALIFIED, MatchResult.LIKELY_QUALIFIED]))))
                for uid in watchers:
                    notify(db, uid, "OPENING", f"Now open: {s.title}", s.status_reason or "", scholarship_id=s.id,
                           dedupe_key=f"open:{s.id}:{today.year}")
            else:
                for uid in watchers:
                    notify(db, uid, "STATUS_CHANGE", f"{s.title} is now {s.status.value.replace('_', ' ').lower()}",
                           s.status_reason or "", scholarship_id=s.id, dedupe_key=f"status:{s.id}:{s.status.value}:{today}")
        p = s.current_period
        if p and p.closes_on and today <= p.closes_on:
            days = (p.closes_on - today).days
            uids = set(db.scalars(select(SavedScholarship.user_id).where(SavedScholarship.scholarship_id == s.id)))
            for uid in uids:
                if days <= prefs(db, uid).deadline_reminder_days:
                    notify(db, uid, "DEADLINE", f"{days} day{'s' if days != 1 else ''} left: {s.title}",
                           f"Applications close on {p.closes_on:%B %d, %Y}. Check your document checklist.",
                           scholarship_id=s.id, dedupe_key=f"deadline:{s.id}:{p.closes_on}")
    db.commit()
    return {"status_changes": changed}
