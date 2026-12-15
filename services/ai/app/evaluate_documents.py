"""Evaluates AI-01 on a synthetic ID set (see scripts/make_synthetic_ids.py).

    python -m app.evaluate_documents --set tune
    python -m app.evaluate_documents --set blind     # run once, after tuning is finished
    python -m app.evaluate_documents --set tune --thresholds '{"ela_moderate": 2.5}' --near 0.15

Expected outcomes: benign -> "No obvious anomaly"; quality -> "Insufficient quality";
tampered and duplicate -> flagged ("Needs manual inspection" or "Suspicious anomaly").
The near-duplicate rule is applied as the API applies it: a duplicate is submitted by another
worker, so it is compared with every clean card; every other image is compared only with
other workers' clean cards. All data is synthetic.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import statistics
from pathlib import Path

from app.documents import (
    LABELS,
    METHOD_VERSION,
    THRESHOLDS,
    analyze,
    decode_signature,
    signature_distance,
)

DATA = Path(__file__).resolve().parent.parent / 'data'
CLASSES = ('benign', 'quality', 'tampered', 'duplicate')
FLAGGED = {'Needs manual inspection', 'Suspicious anomaly'}


def correct(expected: str, label: str) -> bool:
    if expected == 'benign':
        return label == 'No obvious anomaly'
    if expected == 'quality':
        return label == 'Insufficient quality'
    return label in FLAGGED


def run(name: str, thresholds: dict | None = None, near: float | None = None) -> dict:
    limit = THRESHOLDS['near_duplicate_distance'] if near is None else near
    rows = [json.loads(line) for line in (DATA / f'synthetic_ids_{name}.jsonl').read_text(encoding='utf-8').splitlines()]
    folder = DATA / 'synthetic_ids' / name
    results = []
    for r in rows:
        data = (folder / r['file']).read_bytes()
        if hashlib.sha256(data).hexdigest() != r['sha256']:
            raise SystemExit(f'{r["file"]} does not match the manifest: rebuild the set with scripts/make_synthetic_ids.py')
        out = analyze(data, heatmap=False, thresholds=thresholds)
        results.append({**r, 'label': out['label'], 'signature': decode_signature(out['signature']['data']), 'latency': out['latencyMs'], 'reasons': [x['code'] for x in out['reasons']], 'scores': out['scores']})
    clean = [x for x in results if x['variant'] == 'clean']
    for x in results:
        gallery = clean if x['variant'] == 'duplicate' else [c for c in clean if c['base'] != x['base']]
        x['nearestDistance'] = round(min(signature_distance(x['signature'], c['signature']) for c in gallery if c['file'] != x['file']), 3)
        x['nearDuplicate'] = x['nearestDistance'] <= limit
        x['final'] = 'Suspicious anomaly' if x['nearDuplicate'] else x['label']
        x['correct'] = correct(x['expected'], x['final'])

    confusion = {c: {label: 0 for label in LABELS} for c in CLASSES}
    for x in results:
        confusion[x['expected']][x['final']] += 1
    pos = [x for x in results if x['expected'] in ('tampered', 'duplicate')]
    neg = [x for x in results if x['expected'] == 'benign']
    tp = sum(x['final'] in FLAGGED for x in pos)
    fp = sum(x['final'] in FLAGGED for x in neg)
    precision = tp / (tp + fp) if tp + fp else 0.0
    recall = tp / len(pos) if pos else 0.0
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
    cleans = [x for x in results if x['variant'] == 'clean']
    quality = [x for x in results if x['expected'] == 'quality']
    not_quality = [x for x in results if x['expected'] != 'quality']
    variants = sorted({x['variant'] for x in results})
    lat = sorted(x['latency'] for x in results)
    summary = {
        'set': name, 'synthetic': True, 'images': len(results), 'baseCards': len(cleans), 'methodVersion': METHOD_VERSION,
        'thresholds': {**THRESHOLDS, **(thresholds or {})}, 'nearDuplicateDistance': limit,
        'flagging': {'precision': round(precision, 3), 'recall': round(recall, 3), 'f1': round(f1, 3), 'tp': tp, 'fp': fp, 'positives': len(pos), 'negatives': len(neg)},
        'falsePositiveRateClean': round(sum(x['final'] != 'No obvious anomaly' for x in cleans) / len(cleans), 3),
        'flaggedRateClean': round(sum(x['final'] in FLAGGED for x in cleans) / len(cleans), 3),
        'qualityRecall': round(sum(x['final'] == 'Insufficient quality' for x in quality) / len(quality), 3),
        'qualityFalseAlarm': round(sum(x['final'] == 'Insufficient quality' for x in not_quality) / len(not_quality), 3),
        'accuracy': round(sum(x['correct'] for x in results) / len(results), 3),
        'perVariant': {v: round(sum(x['correct'] for x in results if x['variant'] == v) / sum(x['variant'] == v for x in results), 3) for v in variants},
        'confusion': confusion,
        'latencyMs': {'p50': round(statistics.median(lat), 1), 'p95': round(lat[int(0.95 * (len(lat) - 1))], 1)},
    }
    for x in results:
        del x['signature']
    out = folder.parent / f'{name}-results.json'
    out.write_text(json.dumps({'summary': summary, 'results': results}, indent=1), encoding='utf-8')
    return summary


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--set', choices=['tune', 'blind'], required=True)
    parser.add_argument('--thresholds', default='{}')
    parser.add_argument('--near', type=float, default=None)
    args = parser.parse_args()
    print(json.dumps(run(args.set, json.loads(args.thresholds), args.near), indent=1))
