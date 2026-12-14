"""Scholarship knowledge graph: students, providers, scholarships, places, programs and levels as nodes.
Traversals surface opportunities a keyword search misses (e.g. region-wide grants for a provincial student,
STEM-family grants for a specific course, sibling programs of providers you already qualify with)."""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from ..models import CriterionKind as K, MatchResult, Scholarship, StudentMatch, User
from ..ph_geo import REGIONS, norm, region_of
from .matching import EDU_LABEL, course_matches
from .pipeline import visible_filter

GOOD = {MatchResult.QUALIFIED, MatchResult.LIKELY_QUALIFIED}


def build(db: Session, user: User | None, limit: int = 160) -> dict:
    items = db.scalars(select(Scholarship).where(*visible_filter()).options(
        selectinload(Scholarship.criteria), selectinload(Scholarship.provider)).order_by(Scholarship.id.desc()).limit(limit)).all()
    nodes: dict[str, dict] = {}
    edges: list[dict] = []

    def node(nid: str, type_: str, label: str, **meta) -> str:
        nodes.setdefault(nid, {"id": nid, "type": type_, "label": label, **meta})
        return nid

    def edge(a: str, b: str, type_: str, **meta):
        edges.append({"source": a, "target": b, "type": type_, **meta})

    matches = {m.scholarship_id: m for m in db.scalars(select(StudentMatch).where(StudentMatch.user_id == user.id))} if user else {}
    for s in items:
        sid = node(f"s{s.id}", "scholarship", s.title, status=s.status.value, scholarshipId=s.id)
        if s.provider:
            edge(node(f"p{s.provider.id}", "provider", s.provider.name), sid, "OFFERS")
        geo = False
        for c in s.criteria:
            if c.kind == K.PROVINCE:
                pid = node(f"prov:{c.value}", "province", c.value)
                r = region_of(c.value)
                if r:
                    edge(pid, node(f"reg:{r}", "region", REGIONS[r][0]), "IN")
                edge(sid, pid, "OPEN_TO"); geo = True
            elif c.kind == K.REGION:
                edge(sid, node(f"reg:{c.value}", "region", REGIONS.get(c.value, (c.value,))[0]), "OPEN_TO"); geo = True
            elif c.kind == K.MUNICIPALITY:
                edge(sid, node(f"mun:{norm(c.value)}", "municipality", c.value), "OPEN_TO"); geo = True
            elif c.kind == K.COURSE:
                edge(sid, node(f"course:{norm(c.value)}", "course", c.value), "ACCEPTS")
            elif c.kind == K.EDUCATION_LEVEL:
                edge(sid, node(f"lvl:{c.value}", "level", EDU_LABEL.get(c.value, c.value)), "FOR_LEVEL")
        if not geo:
            edge(sid, node("geo:PH", "region", "Nationwide"), "OPEN_TO")

    insights: list[dict] = []
    p = user.profile if user else None
    if user and p:
        me = node("me", "student", "You")
        my_region = p.region or region_of(p.province)
        if p.province:
            pid = node(f"prov:{p.province}", "province", p.province)
            edge(me, pid, "LIVES_IN")
            if my_region:
                edge(pid, node(f"reg:{my_region}", "region", REGIONS[my_region][0]), "IN")
        if p.course:
            cid = node(f"course:{norm(p.course)}", "course", p.course)
            edge(me, cid, "STUDIES")
        if p.education_level:
            edge(me, node(f"lvl:{p.education_level.value}", "level", EDU_LABEL[p.education_level.value]), "AT_LEVEL")
        for sid_, m in matches.items():
            if f"s{sid_}" in nodes and m.result in GOOD:
                edge(me, f"s{sid_}", "MATCHES", result=m.result.value, score=m.score)

        def viable(s):
            m = matches.get(s.id)
            return m is None or m.result != MatchResult.NOT_QUALIFIED

        regional = [s for s in items if viable(s) and my_region and any(c.kind == K.REGION and c.value == my_region for c in s.criteria)
                    and not any(c.kind == K.PROVINCE for c in s.criteria)]
        if regional:
            insights.append({"kind": "REGION_REACH", "title": f"Open to all of {REGIONS[my_region][0]}",
                             "description": f"These don't mention {p.province} by name, but your province is part of the eligible region.",
                             "scholarshipIds": [s.id for s in regional][:8], "path": ["me", f"prov:{p.province}", f"reg:{my_region}"]})
        if p.course:
            fam = [s for s in items if viable(s) and any(c.kind == K.COURSE and norm(c.value) != norm(p.course)
                                                         and course_matches(p.course, c.value) for c in s.criteria)]
            if fam:
                insights.append({"kind": "COURSE_FAMILY", "title": f"Programs that include {p.course}",
                                 "description": "Listed under a broader field (like STEM or Engineering) that covers your program.",
                                 "scholarshipIds": [s.id for s in fam][:8], "path": ["me", f"course:{norm(p.course)}"]})
        good_providers = {s.provider_id for s in items if s.provider_id and matches.get(s.id) and matches[s.id].result in GOOD}
        siblings = [s for s in items if s.provider_id in good_providers and viable(s)
                    and not (matches.get(s.id) and matches[s.id].result in GOOD)]
        if siblings:
            insights.append({"kind": "PROVIDER_AFFINITY", "title": "More from providers you match with",
                             "description": "Other programs from providers whose scholarships you already qualify for.",
                             "scholarshipIds": [s.id for s in siblings][:8], "path": ["me"]})
        nationwide = [s for s in items if viable(s) and not any(c.kind in (K.PROVINCE, K.REGION, K.MUNICIPALITY) for c in s.criteria)
                      and p.education_level and any(c.kind == K.EDUCATION_LEVEL and c.value == p.education_level.value for c in s.criteria)]
        if nationwide:
            insights.append({"kind": "NATIONWIDE", "title": "No location limits",
                             "description": "Nationwide programs for your educational level.",
                             "scholarshipIds": [s.id for s in nationwide][:8], "path": ["me", f"lvl:{p.education_level.value}"]})
    degree = {}
    for e in edges:
        degree[e["source"]] = degree.get(e["source"], 0) + 1
        degree[e["target"]] = degree.get(e["target"], 0) + 1
    for n in nodes.values():
        n["degree"] = degree.get(n["id"], 0)
    return {"nodes": list(nodes.values()), "edges": edges, "insights": insights}
