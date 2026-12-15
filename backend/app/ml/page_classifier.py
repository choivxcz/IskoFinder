"""IskolarFinder's own page classifier: is a fetched page a scholarship announcement students can apply to?

A logistic-regression model on word and word-pair features, written in plain Python (no ML libraries, so it
deploys anywhere). Trained by `python -m app.ml.train` on pages the AI already labelled; runs in microseconds
before any paid AI call. Returns None when no trained model file exists, so callers fall back to the AI."""
from __future__ import annotations

import json
import math
import random
import re
from functools import lru_cache
from pathlib import Path

MODEL_PATH = Path(__file__).with_name("page_classifier.json")
_WORD = re.compile(r"[a-zñ0-9]+")


def features(title: str | None, text: str) -> set[str]:
    """Words and word pairs; title words get their own prefix because a title says more than body text."""
    words = [w for w in _WORD.findall(text[:8000].lower()) if len(w) > 1 and not w.isdigit()]
    out = set(words) | {f"{a}_{b}" for a, b in zip(words, words[1:])}
    out |= {f"t:{w}" for w in _WORD.findall((title or "").lower()) if len(w) > 1}
    return out


def _sigmoid(z: float) -> float:
    return 1 / (1 + math.exp(-max(-30.0, min(30.0, z))))


def train(docs: list[set[str]], labels: list[int], *, epochs: int = 40, lr: float = 0.1, l2: float = 1e-3,
          min_df: int = 2, seed: int = 7) -> dict:
    """Fit logistic regression with SGD. Classes are weighted so the smaller class counts as much as the larger."""
    df: dict[str, int] = {}
    for d in docs:
        for f in d:
            df[f] = df.get(f, 0) + 1
    vocab = {f for f, n in df.items() if n >= min_df}
    pos = sum(labels) or 1
    neg = (len(labels) - sum(labels)) or 1
    cw = {1: len(labels) / (2 * pos), 0: len(labels) / (2 * neg)}
    w: dict[str, float] = {}
    b = 0.0
    order = list(range(len(docs)))
    rng = random.Random(seed)
    for _ in range(epochs):
        rng.shuffle(order)
        for i in order:
            fs = [f for f in docs[i] if f in vocab]
            scale = 1 / math.sqrt(len(fs) or 1)  # long pages must not drown short ones
            g = (_sigmoid(b + scale * sum(w.get(f, 0.0) for f in fs)) - labels[i]) * cw[labels[i]]
            b -= lr * g
            for f in fs:
                w[f] = w.get(f, 0.0) * (1 - lr * l2) - lr * g * scale
    return {"bias": b, "weights": {f: round(v, 5) for f, v in w.items() if abs(v) > 1e-4}}


def score(model: dict, feats: set[str]) -> float:
    """Probability (0..1) that the page is a scholarship announcement."""
    ws = model["weights"]
    fs = [f for f in feats if f in ws]
    return _sigmoid(model["bias"] + sum(ws[f] for f in fs) / math.sqrt(len(fs) or 1))


@lru_cache(maxsize=1)
def load() -> dict | None:
    try:
        return json.loads(MODEL_PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def predict(title: str | None, text: str) -> float | None:
    """Probability the page is a scholarship announcement, or None when no trained model is available."""
    m = load()
    return None if m is None else score(m, features(title, text))


def top_reasons(title: str | None, text: str, n: int = 4) -> list[str]:
    """The words that pushed the decision most toward 'not a scholarship', for the staff-facing reason."""
    m = load()
    if m is None:
        return []
    ws = m["weights"]
    return [f.removeprefix("t:").replace("_", " ") for f in sorted((f for f in features(title, text) if ws.get(f, 0) < 0), key=ws.get)[:n]]


def gate(title: str | None, text: str) -> str | None:
    """A reason to skip the page without calling the AI, or None to send it on. Only pages scoring below the
    trained threshold (set so no real scholarship was skipped in cross-validation) are skipped."""
    m = load()
    p = predict(title, text)
    if p is None or p >= m.get("meta", {}).get("gate_threshold", 0):
        return None
    why = ", ".join(top_reasons(title, text))
    return f"IskolarFinder page classifier: {p:.0%} likely a scholarship announcement" + (f" (signals: {why})" if why else "")
