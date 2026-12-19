"""Public directory + detail (eligibility shown when signed in), stats, reference data, graph, assistant."""
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from ..db import get_db
from ..models import (
    Application, BenefitKind, utcnow, CriterionKind as K, DiscoveryJob, JobStatus, MatchResult, Provider, SavedScholarship,
    Scholarship, ScholarshipStatus as S, Source, StudentMatch, User,
)
from ..ph_geo import REGIONS, TOWNS, canonical_province, region_of, town_key
from ..schemas import ChatIn
from ..security import current_user, hit, optional_user, rate_limit
from ..serializers import card, detail
from ..services import assistant, graph
from ..services.assistant import STATUS_RANK, TIER
from ..services.matching import area_rows, course_matches, facts_from_user, outside_area
from ..services.pipeline import (
    COMMON_SEARCHES, PROVINCE_WIDE, TOWN_SEARCH, match_one, name_source, name_status, request_name_search, request_town_search, town_due, town_name, town_source, town_state, town_status, visible_filter,
)
from ..services.retrieval import bm25, doc_text, toks

router = APIRouter(tags=["scholarships"])
FULL = (selectinload(Scholarship.criteria), selectinload(Scholarship.benefits), selectinload(Scholarship.periods),
        selectinload(Scholarship.provider), selectinload(Scholarship.requirements), selectinload(Scholarship.source))


@router.get("/scholarships")
def list_scholarships(
    q: str | None = Query(None, max_length=200),
    status: list[S] = Query(default=[]),
    region: str | None = None,
    province: str | None = None,
    municipality: str | None = Query(None, max_length=60),
    level: str | None = None,
    course: str | None = Query(None, max_length=120),
    benefit: list[BenefitKind] = Query(default=[]),
    fully_funded: bool = False,
    no_fee: bool = False,
    scope: str | None = Query(None, pattern="^(nearby|province|region|national)$"),
    eligible_only: bool = False,
    sort: str = Query("relevance", pattern="^(relevance|deadline|newest|match|title)$"),
    page: int = Query(1, ge=1), page_size: int = Query(24, ge=1, le=100),
    user: User | None = Depends(optional_user), db: Session = Depends(get_db),
):
    stmt = select(Scholarship).where(*visible_filter()).options(*FULL)
    if status:
        stmt = stmt.where(Scholarship.status.in_(status))
    if fully_funded:
        stmt = stmt.where(Scholarship.is_fully_funded.is_(True))
    if no_fee:
        stmt = stmt.where(Scholarship.has_application_fee.is_(False))
    items = list(db.scalars(stmt).unique())
    # shortcut: geo/course/benefit filters + ranking run in Python over the visible set (fine for thousands of records);
    # push into SQL EXISTS subqueries if the catalogue grows past that.
    p = user.profile if user else None
    picked = bool(region or province or municipality)  # a place typed in the search bar, not a "near you" chip
    if scope and p:
        province = province or (p.province if scope in ("nearby", "province") else None)
        region = region or (p.region or region_of(p.province) if scope == "region" else None)
    prov = canonical_province(province) if province else None
    reg = region if region in REGIONS else (region_of(prov) if prov else None)

    def geo_ok(s) -> bool:
        geo = [c for c in s.criteria if c.kind in (K.PROVINCE, K.REGION, K.MUNICIPALITY)]
        if scope == "national":
            return not geo
        if not (prov or reg):
            return True
        if prov and s.source and (s.source.config or {}).get(TOWN_SEARCH) == f"{PROVINCE_WIDE}|{prov}":
            return True  # found by this province's own search, even if the page never repeated the province name
        if not geo:
            return scope != "nearby"  # nationwide programs also serve a province, except under "nearby"
        if prov and any(c.kind in (K.PROVINCE,) and c.value == prov for c in geo):
            return True
        if prov and scope == "nearby" and p and p.municipality:
            if any(c.kind == K.MUNICIPALITY and town_key(c.value) == town_key(p.municipality) for c in geo):
                return True
        # a region search also covers programs limited to one of its provinces (a Laguna program is in Region IV-A)
        return bool(reg) and scope != "nearby" and any(
            (c.kind == K.REGION and c.value == reg) or (not prov and c.kind == K.PROVINCE and region_of(c.value) == reg) for c in geo)

    items = [s for s in items if geo_ok(s)]
    searched = bool(q and toks(q)) and not scope
    own_area = bool(p) and not picked and not searched
    if own_area:  # other places' programs show only when the student searches a name or picks a place
        facts = facts_from_user(user)
        items = [s for s in items if not outside_area(s, facts)]
    if municipality:  # what that town's web search saved, plus programs limited to the town or its province
        town, key = town_key(municipality), f"{town_name(municipality)}|{prov}"
        items = [s for s in items if (s.source and (s.source.config or {}).get(TOWN_SEARCH) == key)
                 or any(c.kind == K.MUNICIPALITY and town_key(c.value) == town for c in s.criteria)
                 or (prov and any(c.kind == K.PROVINCE and c.value == prov for c in s.criteria))]
    if level:
        items = [s for s in items if not any(c.kind == K.EDUCATION_LEVEL for c in s.criteria)
                 or any(c.kind == K.EDUCATION_LEVEL and c.value == level for c in s.criteria)]
    if course:
        items = [s for s in items if not any(c.kind == K.COURSE for c in s.criteria)
                 or any(c.kind == K.COURSE and course_matches(course, c.value) for c in s.criteria)]
    if benefit:
        items = [s for s in items if {b.kind for b in s.benefits} & set(benefit)]
    matches = {m.scholarship_id: m for m in db.scalars(select(StudentMatch).where(StudentMatch.user_id == user.id))} if user else {}
    if eligible_only and user:
        items = [s for s in items if (m := matches.get(s.id)) and m.result in (MatchResult.QUALIFIED, MatchResult.LIKELY_QUALIFIED)]
    scores = {}
    if q and toks(q):  # a query of only filler words ("scholarship") filters nothing instead of everything
        sc = bm25(q, [doc_text(s) for s in items])
        scores = {s.id: v for s, v in zip(items, sc)}
        items = [s for s in items if scores[s.id] > 0]
    far = date(2999, 1, 1)

    def dl(s):
        p_ = s.current_period
        return p_.closes_on if p_ and p_.closes_on else far

    if sort == "deadline":
        items.sort(key=lambda s: (s.status in (S.CLOSED, S.SUSPENDED), dl(s)))
    elif sort == "newest":
        items.sort(key=lambda s: s.created_at, reverse=True)
    elif sort == "title":
        items.sort(key=lambda s: s.title.lower())
    elif sort == "match" and matches:
        items.sort(key=lambda s: (TIER[matches[s.id].result] if s.id in matches else 9, -(matches[s.id].score if s.id in matches else 0)))
    else:
        # the student's own area first, then nationwide; closed calls stay last
        items.sort(key=lambda s: (-scores.get(s.id, 0), own_area and s.status in (S.CLOSED, S.SUSPENDED), own_area and not area_rows(s),
                                  STATUS_RANK.get(s.status, 9), dl(s)))
    saved = set(db.scalars(select(SavedScholarship.scholarship_id).where(SavedScholarship.user_id == user.id))) if user else set()
    total = len(items)
    page_items = items[(page - 1) * page_size: page * page_size]
    return {"items": [card(s, matches.get(s.id), s.id in saved) for s in page_items], "total": total, "page": page,
            "pageSize": page_size}


@router.get("/scholarships/{sid}")
def get_scholarship(sid: int, user: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    s = db.scalar(select(Scholarship).where(Scholarship.id == sid).options(*FULL))
    if not s or s.verification_status.value in ("REJECTED", "FLAGGED") or s.archived_at:
        raise HTTPException(404, "Scholarship not found")
    if s.duplicate_of_id:
        raise HTTPException(301, f"Merged into {s.duplicate_of_id}", headers={"X-Merged-Into": str(s.duplicate_of_id)})
    m = app = None
    saved = False
    if user:
        m = db.scalar(select(StudentMatch).where(StudentMatch.user_id == user.id, StudentMatch.scholarship_id == sid))
        if m is None and user.profile:
            m = match_one(db, user, s, notify_new=False)
            db.commit()
        saved = bool(db.get(SavedScholarship, (user.id, sid)))
        app = db.scalar(select(Application).where(Application.user_id == user.id, Application.scholarship_id == sid))
    out = detail(s, m, saved, app)
    rel = [x for x in db.scalars(select(Scholarship).where(*visible_filter(), Scholarship.id != sid,
                                                           Scholarship.provider_id == s.provider_id).options(*FULL).limit(4))] \
        if s.provider_id else []
    out["related"] = [card(x) for x in rel]
    return out


@router.get("/stats")
def stats(db: Session = Depends(get_db)):
    vis = visible_filter()
    by_status = dict(db.execute(select(Scholarship.status, func.count()).where(*vis).group_by(Scholarship.status)).all())
    week = db.scalar(select(func.count()).select_from(Scholarship).where(*vis, Scholarship.created_at >= utcnow() - timedelta(days=7)))
    providers = db.scalar(select(func.count(func.distinct(Scholarship.provider_id))).where(*vis))
    demo = db.scalar(select(func.count()).select_from(Scholarship).where(*vis, Scholarship.is_demo.is_(True)))
    total = sum(by_status.values())
    return {"total": total, "open": by_status.get(S.OPEN, 0) + by_status.get(S.CLOSING_SOON, 0),
            "upcoming": by_status.get(S.UPCOMING, 0), "closingSoon": by_status.get(S.CLOSING_SOON, 0),
            "discoveredThisWeek": week, "providers": providers, "demoRecords": demo,
            "byStatus": {k.value: v for k, v in by_status.items()}}


@router.get("/featured")
def featured(user: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    items = db.scalars(select(Scholarship).where(*visible_filter(), Scholarship.status.in_([S.OPEN, S.CLOSING_SOON, S.UPCOMING]))
                       .options(*FULL)).all()
    items = sorted(items, key=lambda s: (s.verification_status.value != "VERIFIED", -s.completeness, STATUS_RANK.get(s.status, 9)))[:6]
    return {"items": [card(s) for s in items]}


@router.get("/activity")
def activity(db: Session = Depends(get_db)):
    """Real discovery work for the public activity feed: finished scans and the newest visible records. Nothing simulated."""
    rows = db.execute(select(DiscoveryJob, Source.name).join(Source, Source.id == DiscoveryJob.source_id)
                      .where(DiscoveryJob.status.in_([JobStatus.SUCCEEDED, JobStatus.PARTIAL]), Source.deleted_at.is_(None))
                      .order_by(DiscoveryJob.finished_at.desc()).limit(6)).all()
    newest = db.scalars(select(Scholarship).where(*visible_filter()).options(selectinload(Scholarship.provider))
                        .order_by(Scholarship.created_at.desc()).limit(5)).all()
    return {
        "scans": [{"source": "Web search" if name.startswith(("Town search:", "Name search:")) else name, "finishedAt": j.finished_at.isoformat() if j.finished_at else None,
                   "read": j.items_fetched, "created": j.scholarships_created, "updated": j.scholarships_updated} for j, name in rows],
        "newest": [{"id": s.id, "title": s.title, "provider": s.provider.name if s.provider else None, "status": s.status.value,
                    "discoveredAt": s.created_at.isoformat()} for s in newest],
    }


class TownIn(BaseModel):
    municipality: str | None = Field(None, min_length=2, max_length=60, pattern=r"^[A-Za-z\u00C0-\u00FF\u00D1\u00F1 .'()-]+$")  # none: the province's own programs
    province: str = Field(max_length=80)


def _province(name: str) -> str:
    p = canonical_province(name)
    if not p:
        raise HTTPException(422, "Unknown province")
    return p


@router.get("/town-search")
def town_search_status(municipality: str | None = Query(None, max_length=60), province: str = Query(..., max_length=80),
                       db: Session = Depends(get_db)):
    """Poll a town's search without starting one."""
    src = town_source(db, municipality, _province(province), create=False)
    return town_status(db, src) if src else {"state": "new", "town": town_name(municipality) if municipality else province, "province": province, "found": 0}


_SEARCH_LIMIT = "You've started 10 live searches this hour. Saved results still show; try again later."


def _starts_search(db: Session, src) -> bool:
    """Only a request that will really spend a web search counts toward the limit, not re-opening saved results."""
    return src is None or (town_state(db, src) not in ("searching", "queued") and town_due(db, src))


@router.post("/town-search")
def start_town_search(body: TownIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Signed-in users only: the first request for a town spends one AI web search; everyone after reuses its results."""
    prov = _province(body.province)
    if _starts_search(db, town_source(db, body.municipality, prov, create=False)):
        hit(db, "town-search", f"user:{user.id}", 10, 3600, _SEARCH_LIMIT)  # per account: visitor addresses can be shared
    return request_town_search(db, body.municipality, prov)


class NameIn(BaseModel):
    query: str = Field(min_length=2, max_length=60)


@router.get("/web-search")
def name_search_status(query: str = Query(..., min_length=2, max_length=60), db: Session = Depends(get_db)):
    """Poll the web search for a name without starting one."""
    src = name_source(db, query, create=False)
    return name_status(db, src) if src else {"state": "new", "query": query.strip(), "found": 0}


@router.post("/web-search")
def start_name_search(body: NameIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Signed-in users only, and only after the index had no match: searches the web once for that name."""
    if _starts_search(db, name_source(db, body.query, create=False)):
        hit(db, "web-search", f"user:{user.id}", 10, 3600, _SEARCH_LIMIT)
    return request_name_search(db, body.query)


@router.get("/reference/popular")
def popular():
    """Names searched ahead of time; the Discover page shows them as quick searches."""
    return {"items": COMMON_SEARCHES}


@router.get("/reference/geo")
def geo():
    return {"regions": [{"code": c, "name": n, "provinces": p} for c, (n, p) in REGIONS.items()], "towns": TOWNS}


@router.get("/reference/providers")
def providers(db: Session = Depends(get_db)):
    return {"items": [{"id": p.id, "name": p.name, "type": p.type.value, "isOfficial": p.is_official}
                      for p in db.scalars(select(Provider).order_by(Provider.name))]}


@router.get("/graph")
def knowledge_graph(user: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    return graph.build(db, user)


@router.post("/assistant/chat", dependencies=[rate_limit("chat", 20, 60)])
def chat(body: ChatIn, user: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    history = [{"role": h.role, "content": h.content[:2000]} for h in body.history]
    return assistant.answer(db, user, body.message, history)
