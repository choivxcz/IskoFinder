"""Train the assistant's question-type model. Run from backend/: python -m app.ml.train_intent

Cross-validation holds out whole seed questions (all their filled-in variants), so the score shows how the model
does on wordings it never saw, not on the same sentence with another scholarship name."""
from __future__ import annotations

import json
import random
from collections import Counter
from datetime import datetime, timezone

from .question_intent import MODEL_PATH, expand, fit, load_seed, rank

VARIANTS = 4


def build(seed: list[tuple[str, str]], rng: random.Random) -> list[tuple[str, str]]:
    return [(i, q) for i, t in seed for q in expand(t, VARIANTS, rng)]


def main() -> None:
    seed = load_seed()
    rng = random.Random(5)
    print(f"{len(seed)} seed questions:", dict(Counter(i for i, _ in seed)))
    order = list(range(len(seed)))
    rng.shuffle(order)
    k, right, confusion = 5, 0, Counter()
    for f in range(k):
        test = set(order[f::k])
        model = {"intents": fit(build([s for j, s in enumerate(seed) if j not in test], rng))}
        for j in test:
            want, q = seed[j]
            got = rank(model, expand(q, 1, rng)[0])[0][0]
            right += got == want
            if got != want:
                confusion[(want, got)] += 1
    acc = right / len(seed)
    print(f"cross-validation on unseen wordings: {acc:.1%} right")
    for (want, got), n in confusion.most_common(6):
        print(f"  {n} x '{want}' read as '{got}'")
    rows = build(seed, rng)
    model = {"intents": fit(rows), "meta": {"trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                                            "seed_questions": len(seed), "examples": len(rows), "cv_accuracy": round(acc, 4)}}
    MODEL_PATH.write_text(json.dumps(model, separators=(",", ":"), sort_keys=True), encoding="utf-8")
    print(f"saved {MODEL_PATH.name} from {len(rows)} examples")


if __name__ == "__main__":
    main()
