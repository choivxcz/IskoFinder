"""Train the page classifier from pages the AI already labelled. Run from backend/: python -m app.ml.train

Labels come only from AI extractions (method LLM), never from the keyword filter or this model itself, so the
model never learns from its own guesses. Prints 5-fold cross-validation results, then picks the gate threshold:
the highest cut-off that rejected no real scholarship in cross-validation (never above 0.5)."""
from __future__ import annotations

import json
import random
from datetime import datetime, timezone

from sqlalchemy import select

from ..db import SessionLocal
from ..models import AnnouncementExtraction, DiscoveredAnnouncement
from .page_classifier import MODEL_PATH, features, score, train


def load_examples() -> list[tuple[set[str], int, str]]:
    with SessionLocal() as db:
        rows = db.execute(
            select(DiscoveredAnnouncement.id, DiscoveredAnnouncement.title, DiscoveredAnnouncement.content_text,
                   AnnouncementExtraction.payload)
            .join(AnnouncementExtraction, AnnouncementExtraction.announcement_id == DiscoveredAnnouncement.id)
            .where(AnnouncementExtraction.method == "LLM")
            .order_by(AnnouncementExtraction.id)
        ).all()
    latest = {r.id: r for r in rows}  # one label per page: its latest AI reading
    return [(features(r.title, r.content_text), int(bool(r.payload.get("is_scholarship"))), r.title or "")
            for r in latest.values()]


def cross_validate(ex: list[tuple[set[str], int, str]], k: int = 5) -> list[tuple[float, int]]:
    """Out-of-fold (probability, label) for every example, folds stratified by label."""
    rng = random.Random(11)
    folds: list[list[int]] = [[] for _ in range(k)]
    for label in (0, 1):
        idx = [i for i, e in enumerate(ex) if e[1] == label]
        rng.shuffle(idx)
        for j, i in enumerate(idx):
            folds[j % k].append(i)
    out: list[tuple[float, int]] = [(0.0, 0)] * len(ex)
    for f in folds:
        test = set(f)
        m = train([e[0] for i, e in enumerate(ex) if i not in test], [e[1] for i, e in enumerate(ex) if i not in test])
        for i in f:
            out[i] = (score(m, ex[i][0]), ex[i][1])
    return out


def main() -> None:
    ex = load_examples()
    pos = sum(e[1] for e in ex)
    print(f"{len(ex)} labelled pages: {pos} scholarship, {len(ex) - pos} not")
    if pos < 10 or len(ex) - pos < 10:
        raise SystemExit("Need at least 10 of each kind to train; run more discovery scans first.")
    oof = cross_validate(ex)
    acc = sum((p >= 0.5) == bool(y) for p, y in oof) / len(oof)
    tp = sum(p >= 0.5 and y for p, y in oof)
    fp = sum(p >= 0.5 and not y for p, y in oof)
    fn = sum(p < 0.5 and y for p, y in oof)
    print(f"cross-validation at 0.5: accuracy {acc:.1%}, precision {tp / max(tp + fp, 1):.1%}, recall {tp / max(tp + fn, 1):.1%}")
    min_pos = min(p for p, y in oof if y)
    threshold = round(min(0.5, min_pos * 0.8), 4)  # margin below the least confident real scholarship
    caught = sum(p < threshold and not y for p, y in oof)
    print(f"gate threshold {threshold}: would skip {caught} of {len(ex) - pos} non-scholarship pages "
          f"and 0 of {pos} scholarships (cross-validation)")
    model = train([e[0] for e in ex], [e[1] for e in ex])
    model["meta"] = {"trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "examples": len(ex),
                     "scholarship": pos, "not_scholarship": len(ex) - pos, "cv_accuracy": round(acc, 4),
                     "gate_threshold": threshold, "gate_cv_caught": caught}
    MODEL_PATH.write_text(json.dumps(model, separators=(",", ":"), sort_keys=True), encoding="utf-8")
    print(f"saved {MODEL_PATH.name}: {len(model['weights'])} weights")


if __name__ == "__main__":
    main()
