"""Evaluates the problem classifier on a labelled JSONL set.

Usage: python -m app.evaluate [data/problems_dev.jsonl]

The bundled set is a developer-written development set. It was used while
writing the lexicon, so its numbers show coverage, not real-world accuracy.
An independent held-out set is still required (see docs/AI_EVALUATION_REPORT.md).
"""

import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

from app.problem import classify


def evaluate(path: Path) -> dict:
    rows = [json.loads(line) for line in path.read_text(encoding='utf-8').splitlines() if line.strip()]
    total = top1 = top3 = chips = abstain_ok = labelled = 0
    no_choice = 0
    by_lang: dict[str, Counter] = defaultdict(Counter)
    confusion: Counter = Counter()
    latency = []
    for row in rows:
        result = classify(row['text'])
        latency.append(result['latencyMs'])
        total += 1
        no_choice += len(result.get('suggestions', [])) < 3
        if row['trade'] is None:
            abstain_ok += int(result['trade'] is None or result['clarifyingQuestion'] is not None or bool(result['hazards']))
            continue
        labelled += 1
        guesses = [result['trade'], *result['alternatives']]
        hit1 = result['trade'] == row['trade']
        top1 += hit1
        top3 += row['trade'] in guesses[:3]
        # What the customer sees: the three quick-pick chips (absent before problem-lexicon-v2).
        chips += row['trade'] in result.get('suggestions', guesses[:3])
        by_lang[row['language']]['n'] += 1
        by_lang[row['language']]['top1'] += hit1
        if not hit1:
            confusion[(row['trade'], result['trade'])] += 1
    latency.sort()
    return {
        'cases': total,
        'labelled': labelled,
        'top1Accuracy': round(top1 / labelled, 3),
        'top3Accuracy': round(top3 / labelled, 3),
        'top3Chips': round(chips / labelled, 3),
        'casesWithoutThreeChoices': no_choice,
        'unlabelledHandled': f'{abstain_ok}/{total - labelled}',
        'byLanguage': {k: f"{v['top1']}/{v['n']}" for k, v in sorted(by_lang.items())},
        'errors': [f'{a} -> {b}: {n}' for (a, b), n in confusion.most_common()],
        'p95LatencyMs': latency[int(0.95 * (len(latency) - 1))],
    }


if __name__ == '__main__':
    target = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / 'data' / 'problems_dev.jsonl')
    print(json.dumps(evaluate(target), indent=2, ensure_ascii=False))
