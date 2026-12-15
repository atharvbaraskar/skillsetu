"""Evaluates AI-02 on a synthetic clip set (see scripts/make_synthetic_videos.py).

    python -m app.evaluate_video --set tune
    python -m app.evaluate_video --set blind      # run once, after tuning is finished
    python -m app.evaluate_video --set tune --thresholds '{"shake_px": 7}'
    python -m app.evaluate_video --set consented  # real clips: data/synthetic_videos_consented.jsonl
                                                  # (same fields; "ranges" optional) and the files in
                                                  # data/synthetic_videos/consented/ (git-ignored)

Measures label agreement with the generation ground truth, agreement on each machine-checkable
rubric item, abstention ("Insufficient quality"), temporal overlap of the reported problem and
activity segments with the true ranges, the cross-upload duplicate check over every pair of
clips, and latency. Trade compatibility is not assessed by video-v2, so its abstention is 100 %.
All clips are synthetic drawings; none of these numbers describes real phone footage.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import statistics
from itertools import combinations
from pathlib import Path

from app import video
from app.video import (
    CHECKS,
    LABELS,
    METHOD_VERSION,
    THRESHOLDS,
    analyze,
    decode_signature,
    signature_overlap,
)

DATA = Path(__file__).resolve().parent.parent / 'data'


def overlap(pred: list[list[float]], truth: list[list[float]], end: float, step: float = 0.1) -> tuple[float, float]:
    """Time-weighted precision and recall of predicted ranges against true ranges."""
    def mask(ranges: list[list[float]]) -> list[bool]:
        return [any(a <= k * step < b for a, b in ranges) for k in range(int(end / step))]
    p, t = mask(pred), mask(truth)
    both = sum(1 for x, y in zip(p, t) if x and y)
    return (both / sum(p) if sum(p) else float('nan'), both / sum(t) if sum(t) else float('nan'))


def run(name: str, thresholds: dict | None = None) -> dict:
    if thresholds:
        video.THRESHOLDS.update(thresholds)
    rows = [json.loads(line) for line in (DATA / f'synthetic_videos_{name}.jsonl').read_text(encoding='utf-8').splitlines()]
    folder = DATA / 'synthetic_videos' / name
    results = []
    for r in rows:
        data = (folder / f'{r["id"]}.mp4').read_bytes()
        if hashlib.sha256(data).hexdigest() != r['sha256']:
            raise SystemExit(f'{r["id"]} does not match the manifest: rebuild the set with scripts/make_synthetic_videos.py')
        out = analyze(data)
        seg = out['segments']
        unusable = [[s['start'], s['end']] for s in seg if s['kind'] in ('dark', 'bright', 'blur', 'no_detail')]
        activity = [[s['start'], s['end']] for s in seg if s['kind'] == 'activity']
        truth_ranges = r.get('ranges') or {}
        results.append({
            'id': r['id'], 'archetype': r['archetype'], 'expected': r['expected_label'], 'label': out['label'],
            'checks': {c['id']: c['status'] == 'met' for c in out['checks']}, 'truth': r['checks'],
            'quality': out['quality'], 'reasons': [x['code'] for x in out['reasons']], 'latencyMs': out['latencyMs'],
            'seconds': r['seconds'], 'duplicate_of': r.get('duplicate_of'),
            'unusable': overlap(unusable, truth_ranges['unusable'], r['seconds']) if truth_ranges.get('unusable') else None,
            'activity': overlap(activity, truth_ranges['activity'], r['seconds']) if truth_ranges.get('activity') else None,
            'signature': decode_signature(out['signature']['data']),
        })
    labels = {x: {y: 0 for y in LABELS} for x in LABELS}
    for x in results:
        labels[x['expected']][x['label']] += 1
    per_check = {}
    for c in CHECKS:
        tp = sum(1 for x in results if not x['truth'][c] and not x['checks'][c])
        fp = sum(1 for x in results if x['truth'][c] and not x['checks'][c])
        fn = sum(1 for x in results if not x['truth'][c] and x['checks'][c])
        agree = sum(1 for x in results if x['truth'][c] == x['checks'][c])
        per_check[c] = {'agreement': round(agree / len(results), 3), 'problems': tp + fn, 'caught': tp, 'falseAlarms': fp, 'missed': fn}
    pairs = []
    for a, b in combinations(results, 2):
        same = a['duplicate_of'] == b['id'] or b['duplicate_of'] == a['id']
        score = max(signature_overlap(a['signature'], b['signature']), signature_overlap(b['signature'], a['signature']))
        flagged = score >= THRESHOLDS['duplicate_share'] and min(len(a['signature']), len(b['signature'])) >= 3
        pairs.append({'a': a['id'], 'b': b['id'], 'same': same, 'score': round(score, 3), 'flagged': flagged})
    dup_tp = sum(1 for p in pairs if p['same'] and p['flagged'])
    dup_fp = sum(1 for p in pairs if not p['same'] and p['flagged'])
    dup_pos = sum(1 for p in pairs if p['same'])

    def mean(values: list[float]) -> float | None:
        values = [v for v in values if not math.isnan(v)]
        return round(statistics.mean(values), 3) if values else None

    correct = sum(1 for x in results if x['expected'] == x['label'])
    flagged_expected = [x for x in results if x['expected'] != 'No obvious anomaly']
    clean_expected = [x for x in results if x['expected'] == 'No obvious anomaly']
    latencies = sorted(x['latencyMs'] for x in results)
    summary = {
        'set': name, 'method': METHOD_VERSION, 'clips': len(results), 'synthetic': all(r.get('synthetic', False) for r in rows),
        'labelAccuracy': round(correct / len(results), 3),
        'labelConfusion': labels,
        'problemClipsFlagged': f'{sum(1 for x in flagged_expected if x["label"] != "No obvious anomaly")}/{len(flagged_expected)}',
        'cleanClipsPassed': f'{sum(1 for x in clean_expected if x["label"] == "No obvious anomaly")}/{len(clean_expected)}',
        'abstention': {'quality': round(sum(1 for x in results if x['label'] == 'Insufficient quality') / len(results), 3), 'tradeCompatibility': 1.0},
        'checks': per_check,
        'segments': {
            'unusablePrecision': mean([x['unusable'][0] for x in results if x['unusable']]),
            'unusableRecall': mean([x['unusable'][1] for x in results if x['unusable']]),
            'activityPrecision': mean([x['activity'][0] for x in results if x['activity']]),
            'activityRecall': mean([x['activity'][1] for x in results if x['activity']]),
        },
        'duplicates': {'pairs': len(pairs), 'truePairs': dup_pos, 'found': dup_tp, 'falsePairs': dup_fp,
                       'highestOtherScore': max((p['score'] for p in pairs if not p['same']), default=0),
                       'lowestTrueScore': min((p['score'] for p in pairs if p['same']), default=None)},
        'latencyMs': {'median': round(statistics.median(latencies), 1), 'max': latencies[-1],
                      'perVideoSecond': round(sum(latencies) / sum(x['seconds'] for x in results), 1)},
        'errors': [{'id': x['id'], 'archetype': x['archetype'], 'expected': x['expected'], 'label': x['label'], 'reasons': x['reasons'], 'quality': x['quality']}
                   for x in results if x['expected'] != x['label']],
        'thresholds': dict(THRESHOLDS),
    }
    return summary


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--set', required=True, help='tune, tune2, blind, blind2, consented or another manifest name')
    parser.add_argument('--thresholds', default=None)
    parser.add_argument('--verbose', action='store_true')
    args = parser.parse_args()
    if not args.set.replace('_', '').isalnum() or not (DATA / f'synthetic_videos_{args.set}.jsonl').exists():
        raise SystemExit(f'No manifest data/synthetic_videos_{args.set}.jsonl')
    summary = run(args.set, json.loads(args.thresholds) if args.thresholds else None)
    if (args.set.startswith('blind') or args.set == 'consented') and not args.thresholds:
        (DATA / f'synthetic_videos_{args.set}-results.json').write_text(json.dumps(summary, indent=2) + '\n', encoding='utf-8')
    print(json.dumps(summary if args.verbose else {k: v for k, v in summary.items() if k != 'thresholds'}, indent=2))


if __name__ == '__main__':
    main()
