"""Duplicate detection: same program announced by several sources or re-announced each cycle."""
import hashlib
import re
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from ..ph_geo import norm

_NOISE = {
    "the", "of", "for", "and", "a", "an", "in", "to", "on", "s", "program", "programs", "programme", "scholarship",
    "scholarships", "grant", "grants", "call", "applications", "application", "now", "open", "opens", "is",
    "ay", "sy", "school", "accepting", "students", "student", "opens", "opening", "apply", "year", "academic", "announcement", "batch", "cycle", "new", "first", "semester",
}
_YEAR = re.compile(r"^(19|20)\d{2}$")


def tokens(*parts: str | None) -> set[str]:
    out = set()
    for p in parts:
        for t in norm(p).split():
            if t not in _NOISE and not _YEAR.match(t) and len(t) > 1:
                out.add(t)
    return out


def fingerprint(title: str, provider: str | None) -> str:
    """Stable id for a program across years: noise words and years removed, order-independent."""
    key = " ".join(sorted(tokens(title))) + "|" + " ".join(sorted(tokens(provider)))
    return hashlib.sha256(key.encode()).hexdigest()[:32]


def jaccard(a: set[str], b: set[str]) -> float:
    return len(a & b) / len(a | b) if a and b else 0.0


def canonical_url(url: str | None) -> str | None:
    if not url:
        return None
    p = urlsplit(url.strip())
    q = [(k, v) for k, v in parse_qsl(p.query) if not k.lower().startswith(("utm_", "fbclid", "gclid"))]
    path = p.path.rstrip("/") or "/"
    return urlunsplit((p.scheme.lower(), p.netloc.lower().removeprefix("www."), path, urlencode(q), ""))


def is_duplicate(
    title_a: str, provider_a: str | None, url_a: str | None,
    title_b: str, provider_b: str | None, url_b: str | None,
) -> tuple[bool, str]:
    if fingerprint(title_a, provider_a) == fingerprint(title_b, provider_b):
        return True, "same program fingerprint"
    if url_a and canonical_url(url_a) == canonical_url(url_b):
        return True, "same announcement URL"
    pa, pb = tokens(provider_a), tokens(provider_b)
    same_provider = not pa or not pb or jaccard(pa, pb) >= 0.5
    sim = jaccard(tokens(title_a), tokens(title_b))
    if same_provider and sim >= 0.75:
        return True, f"title similarity {sim:.2f} with same provider"
    return False, ""
