"""Train the duplicate checker:  python -m app.ml.train_dupes"""
from __future__ import annotations

import json
import random

from .duplicates import DATA_PATH, MODEL_PATH, THRESHOLD, fit, load_pairs, pair_features
from .page_classifier import score


def cross_validate(rows, k: int = 5, seed: int = 7) -> dict:
    rows = rows[:]
    random.Random(seed).shuffle(rows)
    tp = fp = fn = tn = 0
    for i in range(k):
        test = rows[i::k]
        train_rows = [r for j, r in enumerate(rows) if j % k != i]
        model = fit(train_rows)
        for a, b, y in test:
            hit = score(model, pair_features(a, b)) >= THRESHOLD
            tp += hit and y; fp += hit and not y; fn += (not hit) and y; tn += (not hit) and not y
    return {"pairs": len(rows), "duplicates": tp + fn, "found": tp, "missed": fn, "false_alarms": fp,
            "accuracy": round((tp + tn) / len(rows), 3), "precision": round(tp / ((tp + fp) or 1), 3),
            "recall": round(tp / ((tp + fn) or 1), 3)}


def main() -> None:
    rows = load_pairs(DATA_PATH)
    print("cross-validation on unseen pairs:", cross_validate(rows))
    MODEL_PATH.write_text(json.dumps(fit(rows), separators=(",", ":")), encoding="utf-8")
    print("saved", MODEL_PATH.name)


if __name__ == "__main__":
    main()
