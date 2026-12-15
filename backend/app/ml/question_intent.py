"""IskolarFinder's own question-type model for the assistant: what kind of answer does a question need?

One logistic-regression model per type (one-vs-rest), trained with the page classifier's plain-Python trainer on
app/ml/data/questions.tsv. Runs without any outside AI; used to compose answers when no AI writer is available."""
from __future__ import annotations

import json
import random
import re
from functools import lru_cache
from pathlib import Path

from .page_classifier import features, score, train

MODEL_PATH = Path(__file__).with_name("question_intent.json")
DATA_PATH = Path(__file__).parent / "data" / "questions.tsv"
INTENTS = ("deadline", "requirements", "eligibility", "benefits", "how_to_apply", "fit", "general")
FILL = {
    "name": ["DOST-SEI scholarship", "CHED merit scholarship", "SM Foundation scholarship", "OWWA ELAP", "TES",
             "Gokongwei scholarship", "the city scholarship", "Landbank Gawad Patnubay"],
    "course": ["Computer Science", "Nursing", "Education", "Engineering", "Accountancy", "IT", "Agriculture"],
    "place": ["Laguna", "Pagsanjan", "Iloilo City", "Cebu", "Quezon City", "Albay", "Davao"],
}


def load_seed() -> list[tuple[str, str]]:
    rows = []
    for line in DATA_PATH.read_text(encoding="utf-8").splitlines():
        if line.strip() and not line.startswith("#"):
            intent, q = line.split("\t", 1)
            assert intent in INTENTS, intent
            rows.append((intent, q.strip()))
    return rows


def expand(template: str, n: int, rng: random.Random) -> list[str]:
    """Fill {name}/{course}/{place} with n different picks; templates without slots stay as they are."""
    if "{" not in template:
        return [template]
    return list({re.sub(r"\{(\w+)\}", lambda m: rng.choice(FILL[m.group(1)]), template) for _ in range(n)})


def qfeatures(question: str) -> set[str]:
    """Word and word-pair features plus 5-letter stems, so 'deadlines'/'deadline' and 'qualified'/'qualify' match."""
    f = features(None, question)
    return f | {f"s:{w[:5]}" for w in f if "_" not in w and len(w) > 5}


def fit(rows: list[tuple[str, str]]) -> dict:
    docs = [qfeatures(q) for _, q in rows]
    return {i: train(docs, [int(r[0] == i) for r in rows], min_df=1, epochs=60) for i in INTENTS}


def rank(model: dict, question: str) -> list[tuple[str, float]]:
    f = qfeatures(question)
    return sorted(((i, score(m, f)) for i, m in model["intents"].items()), key=lambda x: -x[1])


@lru_cache(maxsize=1)
def load() -> dict | None:
    try:
        return json.loads(MODEL_PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def predict(question: str) -> tuple[str, float]:
    """(intent, confidence). Falls back to 'general' with no model or when no type is clearly ahead."""
    m = load()
    if m is None:
        return "general", 0.0
    (best, p), (_, p2) = rank(m, question)[:2]
    return (best, p) if p >= 0.5 and p - p2 >= 0.15 else ("general", p)
