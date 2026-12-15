# Phase D2: AI-02 evaluation results and model card

**Branch** `pr/phase-d2-video-eval` → **base** `pr/phase-d1-video-ai`. About 660 changed lines, mostly generated result JSON.

## What
- **Results** of `python -m app.evaluate_video --set <name>` for tune, tune2, blind (v1) and blind2 (v2), in `services/ai/data/synthetic_videos_*-results.json`. On `feat/phase-d-video`, each blind result was committed straight after its single run: b5569dc for v1, 05614bd for v2.
- **Blind sets** in `services/ai/data/BLIND_SET.md`: the AI-02 v1 and v2 entries, including why v1 stopped being blind.
- **`docs/model-cards/AI-02.md`** covers:
  - method, labels and the rubric;
  - the COCO class check per trade;
  - the results;
  - what was rejected during tuning;
  - limits and privacy.
- **AI evaluation report:** an AI-02 section.

## Results (synthetic clips only)

| Set | Method | Labels | Copies found | False pairs |
|---|---|---|---|---|
| tune | video-v2 | 29/29 | 2/2 | 0/404 |
| tune2 | video-v2 | 27/27 | 6/6 | 0/345 |
| blind v1, run once | video-v1 | 34/36 | 1/3 | 0/627 |
| blind v2, run once | video-v2 | 37/37 | 4/4 | 0/662 |

Blind v2:
- Every measurable rubric item agrees on every clip.
- Unusable segments: precision 1.000, recall 0.976. Activity segments: precision 0.999, recall 0.916.
- Median 662 ms per clip.
- **The weakest true copy scored exactly the threshold (0.375).** There is no margin; this is stated in the model card.

## Not claimed
- No real-world accuracy: there are no consented clips yet, and the brief's 20 are still needed.
- No reviewer agreement or review time.
- No trade recognition.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
