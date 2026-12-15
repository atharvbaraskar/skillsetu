# Phase C2: AI-05 ranking evaluation and model card

**Branch** `pr/phase-c2-ranking-eval` → **base** `pr/phase-c1-trust-match`. About 840 changed lines (430 of them are generated data).

## What
- `scripts/make_ranking_eval.mjs` creates `services/ai/data/ranking_eval_v1.jsonl`:
  - 64 synthetic requests and 455 candidates;
  - every candidate has a suitability label from 0 to 3 under the written `rubric-v1`;
  - the labels were committed in afa168c, before any ranker ran.
- `scripts/evaluate_ranking.ts` compares distance-only, skill-only, match-v1 and match-v2 using the production `rank()` and `computeTrust()`. It reports:
  - top-1 suitability, Precision@3, NDCG@3 and newcomer exposure;
  - paired bootstrap intervals;
  - weight sensitivity at ±10 points.
- `docs/model-cards/AI-05.md` and a section in the AI evaluation report.

## Results (synthetic; developer rubric labels, not independent judges)

| Ranker | Top-1 suitable | NDCG@3 | Newcomer in top 3 |
|---|---|---|---|
| distance-only | 0.750 | 0.710 | 0.766 |
| skill-only | 0.750 | 0.733 | 0.609 |
| match-v1 | 0.828 | 0.779 | 0.531 |
| match-v2 | 0.906 | 0.787 | 0.641 |

- match-v2 beats distance-only and skill-only; the 95 % intervals exclude zero.
- Against match-v1 the difference is +0.007 (−0.016 to 0.032), which is not significant.
- The weights were not changed, because tuning on this set would mean tuning on the evaluation data.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
