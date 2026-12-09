"""problem-ml-v1: a trained comparator for AI-03.

TF-IDF over character n-grams (2 to 5, inside word boundaries) and a
class-balanced logistic regression, trained only on problems_dev.jsonl and
problems_round2.jsonl. Character n-grams cope with typos, Hinglish spelling
variants and Devanagari word endings without a word list.

This module is for evaluation (app.compare). The live endpoint keeps using
problem-lexicon-v2 unless the blind-set comparison in
docs/AI_EVALUATION_REPORT.md shows that a hybrid helps. Every setting below was
fixed before the blind set was run.
"""

from __future__ import annotations

import json
from pathlib import Path

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline, make_pipeline

from app.problem import normalize

MODEL_VERSION = 'problem-ml-v1'
NONE = '__none__'
# Below this probability the model abstains, like the lexicon does when nothing matches.
ABSTAIN_BELOW = 0.30
DATA = Path(__file__).resolve().parent.parent / 'data'
TRAINING_FILES = ('problems_dev.jsonl', 'problems_round2.jsonl')


def load(path: Path) -> list[dict]:
    return [json.loads(line) for line in path.read_text(encoding='utf-8').splitlines() if line.strip()]


def training_rows() -> list[dict]:
    return [row for name in TRAINING_FILES for row in load(DATA / name)]


def build() -> Pipeline:
    return make_pipeline(
        TfidfVectorizer(analyzer='char_wb', ngram_range=(2, 5), sublinear_tf=True),
        LogisticRegression(C=10.0, max_iter=3000, class_weight='balanced'),
    )


def train(rows: list[dict] | None = None) -> Pipeline:
    rows = training_rows() if rows is None else rows
    model = build()
    model.fit([normalize(r['text']) for r in rows], [r['trade'] or NONE for r in rows])
    return model


def predict(model: Pipeline, text: str) -> dict:
    """Returns the best trade (or None when unsure or out of scope) and the top three trades."""
    probabilities = model.predict_proba([normalize(text)])[0]
    ranked = sorted(zip(model.classes_, probabilities, strict=True), key=lambda item: item[1], reverse=True)
    trades = [(label, float(p)) for label, p in ranked if label != NONE]
    best, best_p = ranked[0]
    trade = None if best == NONE or best_p < ABSTAIN_BELOW else str(best)
    return {
        'trade': trade,
        'top3': [str(label) for label, _ in trades[:3]],
        'confidence': round(float(best_p), 3),
        'method': MODEL_VERSION,
    }
