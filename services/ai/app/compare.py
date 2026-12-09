"""Compares problem-lexicon-v2, problem-ml-v1 and the lexicon-first hybrid on one labelled set.

Usage: python -m app.compare data/problems_blind_v1.jsonl

The hybrid is fixed in advance: the lexicon answers; only when the lexicon
abstains (no trade) does the ML model's answer fill in. Urgency always comes
from the lexicon, because the ML model does not predict it. The optional
Ollama stage is switched off for the run so the numbers are reproducible.
"""

from __future__ import annotations

import json
import os
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path

os.environ.pop('OLLAMA_URL', None)

from app import ml
from app.problem import classify

URGENCY = ('normal', 'high', 'emergency')


def pct(values: list[float], q: float) -> float:
    ordered = sorted(values)
    return round(ordered[int(q * (len(ordered) - 1))], 2)


def macro_f1(pairs: list[tuple[str, str]]) -> dict:
    per = {}
    for label in URGENCY:
        tp = sum(gold == label and pred == label for gold, pred in pairs)
        fp = sum(gold != label and pred == label for gold, pred in pairs)
        fn = sum(gold == label and pred != label for gold, pred in pairs)
        precision = tp / (tp + fp) if tp + fp else 0.0
        recall = tp / (tp + fn) if tp + fn else 0.0
        per[label] = round(2 * precision * recall / (precision + recall), 3) if precision + recall else 0.0
    return {'macroF1': round(sum(per.values()) / len(per), 3), 'perClassF1': per,
            'confusion': {f'{g}->{p}': n for (g, p), n in sorted(Counter(pairs).items()) if g != p}}


def run(rows: list[dict], predict) -> dict:
    labelled = [r for r in rows if r['trade'] is not None]
    unlabelled = [r for r in rows if r['trade'] is None]
    top1 = top3 = abstained_labelled = 0
    by_lang: dict[str, Counter] = defaultdict(Counter)
    by_style: dict[str, Counter] = defaultdict(Counter)
    errors: dict[str, Counter] = defaultdict(Counter)
    latency: list[float] = []
    abstained = 0
    oos_abstained = 0
    for row in rows:
        start = time.perf_counter()
        trade, top = predict(row['text'])
        latency.append((time.perf_counter() - start) * 1000)
        abstained += trade is None
        if row['trade'] is None:
            oos_abstained += trade is None
            continue
        hit = trade == row['trade']
        top1 += hit
        top3 += row['trade'] in top[:3]
        abstained_labelled += trade is None
        by_lang[row['language']]['n'] += 1
        by_lang[row['language']]['top1'] += hit
        by_style[row['style']]['n'] += 1
        by_style[row['style']]['top1'] += hit
        if not hit:
            errors[row['language']][f"{row['trade']} -> {trade}"] += 1
    return {
        'labelled': len(labelled),
        'top1': round(top1 / len(labelled), 3),
        'top3': round(top3 / len(labelled), 3),
        'abstentionRate': round(abstained / len(rows), 3),
        'abstainedOnLabelled': abstained_labelled,
        'outOfScopeOrVagueAbstained': f'{oos_abstained}/{len(unlabelled)}',
        'top1ByLanguage': {k: f"{v['top1']}/{v['n']} ({v['top1'] / v['n']:.3f})" for k, v in sorted(by_lang.items())},
        'top1ByStyle': {k: f"{v['top1']}/{v['n']}" for k, v in sorted(by_style.items())},
        'errorsByLanguage': {k: dict(v.most_common()) for k, v in sorted(errors.items())},
        'latencyMs': {'p50': pct(latency, 0.5), 'p95': pct(latency, 0.95)},
    }


def compare(path: Path) -> dict:
    rows = ml.load(path)
    model = ml.train()

    def lexicon(text: str):
        result = classify(text)
        return result['trade'], [t for t in [result['trade'], *result['alternatives']] if t] or result['suggestions']

    def chips(text: str):
        # What the customer actually sees: three quick-pick trades, never empty.
        result = classify(text)
        return result['trade'], result['suggestions']

    def learned(text: str):
        result = ml.predict(model, text)
        return result['trade'], result['top3']

    def hybrid(text: str):
        result = classify(text)
        if result['trade'] is not None:
            return result['trade'], [t for t in [result['trade'], *result['alternatives']] if t]
        guess = ml.predict(model, text)
        return guess['trade'], guess['top3']

    urgency_pairs = [(r['urgency'], classify(r['text'])['urgency']) for r in rows]
    return {
        'set': path.name,
        'cases': len(rows),
        'languages': dict(Counter(r['language'] for r in rows)),
        'trainingRows': len(ml.training_rows()),
        'problem-lexicon-v2': run(rows, lexicon),
        'problem-lexicon-v2 (three chips shown to the customer)': {k: v for k, v in run(rows, chips).items() if k in ('top1', 'top3')},
        ml.MODEL_VERSION: run(rows, learned),
        'hybrid (lexicon, ML when lexicon abstains)': run(rows, hybrid),
        'urgency (problem-lexicon-v2)': macro_f1(urgency_pairs),
    }


if __name__ == '__main__':
    target = Path(sys.argv[1] if len(sys.argv) > 1 else ml.DATA / 'problems_blind_v1.jsonl')
    print(json.dumps(compare(target), indent=2, ensure_ascii=False))
