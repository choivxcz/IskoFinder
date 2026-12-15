"""Built-in duplicate checker: scores how likely two scholarship records are the same program.

Same logistic-regression trainer as the page classifier, fed features of a *pair* of records:
title overlap, provider match, program codes, links, and the words that differ.
Staff confirm every merge; the model only proposes pairs.
"""
from __future__ import annotations

import csv
import json
import re
from functools import lru_cache
from itertools import combinations
from pathlib import Path
from urllib.parse import urlparse

from .page_classifier import score, train

MODEL_PATH = Path(__file__).with_name("duplicates.json")
DATA_PATH = Path(__file__).parent / "data" / "duplicate_pairs.tsv"
THRESHOLD = 0.5
_WORD = re.compile(r"[a-zñ0-9]+")
_STOP = {"scholarship", "scholarships", "program", "programs", "programme", "the", "of", "for", "and", "ng", "sang",
         "sa", "a", "an", "in", "to", "on", "is", "its", "grant", "grants", "ay", "inc", "philippines", "ph", "now"}
_OVERVIEW = re.compile(r"\b(programs|scholarships|guide|list)\b|\([^)]*,[^)]*\)", re.I)


def words(title: str) -> set[str]:
    return {w for w in _WORD.findall((title or "").lower().replace("&", "")) if len(w) > 1 and w not in _STOP and not re.fullmatch(r"(19|20)\d\d", w)}


def codes(title: str) -> set[str]:
    """Program codes in brackets, e.g. 'Tertiary Education Subsidy (TES)' -> {'tes'}."""
    return {c.lower() for part in re.findall(r"\(([^)]*)\)", title or "") for c in re.findall(r"[A-Za-z]{2,8}", part)}


def provider_words(name: str) -> set[str]:
    ws = {w for w in _WORD.findall((name or "").lower()) if w not in _STOP | {"foundation", "of", "and"}}
    initials = "".join(w[0] for w in _WORD.findall((name or "").lower()) if w not in {"of", "and", "the"})
    return ws | ({initials} if len(initials) >= 3 else set())


def same_provider(a: str, b: str) -> bool | None:
    pa, pb = provider_words(a), provider_words(b)
    if not pa or not pb:
        return None
    return bool(pa & pb) and (len(pa & pb) / min(len(pa), len(pb)) >= 0.5)


def _host(url: str | None) -> str:
    return (urlparse(url or "").netloc or "").lower().removeprefix("www.")


def pair_features(a: dict, b: dict) -> set[str]:
    """a, b: {'title', 'provider', 'url'}. Symmetric: f(a, b) == f(b, a)."""
    wa, wb = words(a["title"]), words(b["title"])
    j = len(wa & wb) / len(wa | wb) if wa | wb else 0.0
    prov = {True: "prov_same", False: "prov_diff", None: "prov_unknown"}[same_provider(a.get("provider", ""), b.get("provider", ""))]
    f = {f"tj{min(int(j * 5), 4)}", prov, f"tj{min(int(j * 5), 4)}|{prov}"}
    if wa and wb and (wa <= wb or wb <= wa):
        f.add("subset")
    ca, cb = codes(a["title"]), codes(b["title"])
    if ca and cb:
        f.add("codes_same" if ca & cb else "codes_diff")
    f.add(f"overview{bool(_OVERVIEW.search(a['title'] or '')) + bool(_OVERVIEW.search(b['title'] or ''))}")
    if a.get("url") and a.get("url") == b.get("url"):
        f.add("same_url")
    f |= {f"d:{w}" for w in wa ^ wb}
    return f


def differing_words(a: dict, b: dict) -> list[str]:
    return sorted(words(a["title"]) ^ words(b["title"]))


def load_pairs(path: Path = DATA_PATH) -> list[tuple[dict, dict, int]]:
    rows = []
    with path.open(encoding="utf-8", newline="") as fh:
        for r in csv.reader(fh, delimiter="\t"):
            if not r or r[0].startswith("#"):
                continue
            label, ta, pa, ua, tb, pb, ub = r
            rows.append(({"title": ta, "provider": pa, "url": ua}, {"title": tb, "provider": pb, "url": ub}, int(label)))
    return rows


def fit(rows: list[tuple[dict, dict, int]]) -> dict:
    return train([pair_features(a, b) for a, b, _ in rows], [y for *_, y in rows], epochs=60, min_df=1)


@lru_cache(maxsize=1)
def load() -> dict | None:
    try:
        return json.loads(MODEL_PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def predict(a: dict, b: dict) -> float | None:
    model = load()
    return None if model is None else score(model, pair_features(a, b))


def find_pairs(records: list[dict], dismissed: set[frozenset[int]] = frozenset(), threshold: float = THRESHOLD) -> list[dict]:
    """records: [{'id', 'title', 'provider', 'url'}]. Returns likely duplicate pairs, most likely first."""
    model = load()
    if model is None:
        return []
    out = []
    # shortcut: compares every pair that shares a title word or provider (fine for a few thousand records); add blocking by provider when it grows past that.
    for a, b in combinations(records, 2):
        if frozenset((a["id"], b["id"])) in dismissed:
            continue
        if not (words(a["title"]) & words(b["title"])) and not same_provider(a["provider"], b["provider"]):
            continue
        p = score(model, pair_features(a, b))
        if p >= threshold:
            out.append({"a": a, "b": b, "score": round(p, 3), "sameProvider": same_provider(a["provider"], b["provider"]),
                        "differingWords": differing_words(a, b)})
    return sorted(out, key=lambda r: -r["score"])
