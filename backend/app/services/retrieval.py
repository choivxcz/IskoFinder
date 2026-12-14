"""Retrieval for the assistant and search: structured filters parsed from the question + BM25 ranking.
shortcut: lexical BM25 computed in-process over visible records (fine for thousands); switch to embeddings
(e.g. Voyage + pgvector) when the catalogue or paraphrase-heavy queries outgrow it."""
from __future__ import annotations

import math
import re
from collections import Counter
from dataclasses import dataclass, field
from datetime import date

from ..ph_geo import find_provinces, find_regions, norm, region_of

_STOP = set("a an the of for and or to in on at is are am i my me can what which who how do does there any with that this be "
            "find show scholarships scholarship give list please available about".split())


def toks(s: str) -> list[str]:
    return [t for t in norm(s).split() if t not in _STOP and len(t) > 1]


def doc_text(s) -> str:
    parts = [s.title, s.provider.name if s.provider else "", s.description or "", s.scope or "",
             " ".join(c.description for c in s.criteria), " ".join(b.description for b in s.benefits),
             " ".join(b.kind.value.replace("_", " ") for b in s.benefits), " ".join(r.name for r in s.requirements)]
    return " ".join(parts)


def bm25(query: str, docs: list[str], k1: float = 1.4, b: float = 0.75) -> list[float]:
    q = toks(query)
    tokd = [toks(d) for d in docs]
    if not q or not docs:
        return [0.0] * len(docs)
    avg = sum(map(len, tokd)) / len(tokd) or 1
    df = Counter(t for d in tokd for t in set(d))
    N = len(docs)
    scores = []
    for d in tokd:
        tf = Counter(d)
        sc = 0.0
        for t in q:
            if tf[t]:
                idf = math.log(1 + (N - df[t] + 0.5) / (df[t] + 0.5))
                sc += idf * tf[t] * (k1 + 1) / (tf[t] + k1 * (1 - b + b * len(d) / avg))
        scores.append(sc)
    return scores


@dataclass
class QueryIntent:
    provinces: list[str] = field(default_factory=list)
    regions: list[str] = field(default_factory=list)
    open_now: bool = False
    deadline_this_month: bool = False
    monthly_allowance: bool = False
    no_gwa: bool = False
    eligibility: bool = False
    upcoming: bool = False


def parse_intent(q: str) -> QueryIntent:
    ql = q.lower()
    return QueryIntent(
        provinces=find_provinces(q), regions=find_regions(q),
        open_now=bool(re.search(r"right now|currently|open now|accepting|can i apply|apply now|open", ql)),
        deadline_this_month=bool(re.search(r"this month|deadlines? (this|in) ", ql)),
        monthly_allowance=bool(re.search(r"monthly|allowance|stipend", ql)),
        no_gwa=bool(re.search(r"(no|without|don'?t require|do not require)[^.]{0,30}(gwa|grade)", ql)),
        eligibility=bool(re.search(r"eligib|qualif|can i|am i|for me|i qualify|missing", ql)),
        upcoming=bool(re.search(r"upcoming|open soon|will open|opening soon", ql)),
    )


def apply_intent(items: list, intent: QueryIntent, today: date | None = None) -> list:
    from ..models import BenefitKind, CriterionKind as K, ScholarshipStatus as S
    today = today or date.today()
    out = []
    for s in items:
        geo = [c for c in s.criteria if c.kind in (K.PROVINCE, K.REGION, K.MUNICIPALITY)]
        wanted_regions = {region_of(p) for p in intent.provinces} | set(intent.regions)
        if (intent.provinces or intent.regions) and geo and not any(
                (c.kind == K.PROVINCE and c.value in intent.provinces) or (c.kind == K.REGION and c.value in wanted_regions)
                for c in geo):
            continue
        if intent.open_now and s.status not in (S.OPEN, S.CLOSING_SOON) and not intent.upcoming:
            continue
        if intent.upcoming and s.status != S.UPCOMING:
            continue
        p = s.current_period
        if intent.deadline_this_month and not (p and p.closes_on and p.closes_on.year == today.year and p.closes_on.month == today.month):
            continue
        if intent.monthly_allowance and not any(b.kind == BenefitKind.MONTHLY_ALLOWANCE for b in s.benefits):
            continue
        if intent.no_gwa and any(c.kind in (K.MAX_GWA, K.MIN_PERCENT_GRADE) for c in s.criteria):
            continue
        out.append(s)
    return out
