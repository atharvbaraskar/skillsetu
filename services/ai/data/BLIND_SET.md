# problems_blind_v1.jsonl: blind AI-03 test set

Committed on 2026-12-09 **before it was run even once**. Never tune the lexicon, the ML model or any threshold on it. If anyone looks at its errors to change a method, record that in docs/AI_EVALUATION_REPORT.md and write `problems_blind_v2`.

- 312 cases: English 82, Hinglish 80, Hindi 75, Marathi 75.
- Fields: `id`, `text`, `trade` (one of the eight trades, or `null`), `urgency` (`normal`, `high`, `emergency`), `language`, `style`.
- Styles: plain, typo, slang, short, long, polite, mixed (two problems; the label is the problem the customer asks to fix first, or the trade that fixes the root cause), vague, out-of-scope.
- No text matches the dev, held-out or round-2 sets after normalisation (checked by script, which printed only ids). No duplicates inside the set.

## Labelling rules (written before any run)

- **trade**: the trade a Pune household would call. A vehicle problem is `mechanic`, even when it mentions an AC or a battery. A leak from a washing machine or RO unit is `appliance-technician`. A jammed door lock is `carpenter`. Damp walls and cracks are `mason`. `null` means no trade on SkillSetu fits (pest control, cleaning, tutoring, gadgets, gas leaks) or the text does not say what is wrong.
- **urgency**:
  - `emergency`: an immediate risk to people or property (sparks, smoke, burning smell, electric shock, burst pipe flooding, falling plaster or walls, gas smell).
  - `high`: an essential service is down (no water, no power), someone is locked out or stranded, or the customer asks for urgent help.
  - `normal`: everything else.

## Limitation

The same author (Claude, for the team) wrote this set and the `problem-lexicon-v2` word lists, without reopening the older sets. The set is blind to tuning, but it is not independent of the author's vocabulary. A teammate-written set would be stronger evidence.

# synthetic_videos_blind.jsonl: blind AI-02 test set

Generated with `python scripts/make_synthetic_videos.py --set blind` (seed 302) and committed on 2026-12-16 **before any analyser was run on it**. Never tune a `video-v1` threshold on it; it is run once with `python -m app.evaluate_video --set blind`. If anyone looks at its errors to change the method, record that in docs/AI_EVALUATION_REPORT.md and generate a new blind set with a new seed.

- 36 clips (33 drawn clips and 3 re-uploaded copies of good clips: cropped 3–8 %, rescaled to 75–90 %, brightened 5–15 %, re-encoded). The clips are git-ignored; the generator rebuilds them and the manifest holds each file's SHA-256.
- Ground truth comes from the generation parameters (see the generator's docstring). It measures whether the checks recover known recording problems. It is not a human judgement of real footage and says nothing about skill.
- The ground-truth rule for the blank-wall clip was fixed on the tuning set before this set was generated (activity counts only in footage that shows the work area).

## Limitation

Drawn scenes are far cleaner than phone footage: no compression from messaging apps, no autofocus hunting, no real hands or tools. Results on this set are an upper bound. Consented real clips are needed before any claim about real uploads.

# synthetic_videos_blind2.jsonl: second blind AI-02 test set

Blind set v1 was run once (results in `synthetic_videos_blind-results.json`: 34/36 labels, 1 of 3 copies found). Its summary showed three error classes (a missed loop, an idle clip wrongly flagged as repeated footage, missed copies). To fix them without tuning on v1, a second tuning set (`--set tune2`, seed 311, more copies, loops and idle clips) was generated and used for all changes. This second blind set (`--set blind2`, seed 312, the v1 mix plus one more copy: 37 clips) was generated and committed on 2026-12-16 **before any analyser was run on it**, and is run once with the final `video-v2` method. Blind set v1 is no longer used for any decision.
