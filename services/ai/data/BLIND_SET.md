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
