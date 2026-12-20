# Trust score algorithm (AI-05, `trust-v1`)

Source: `services/api/src/trust.ts`. Tests: `services/api/test/trust.test.ts`, `services/api/test/trust.integration.ts`. Evaluation and limits: docs/model-cards/AI-05.md.

trust-v1 is a deterministic formula, not a trained model, and it is not calibrated, so it is shown as advisory. It turns facts SkillSetu recorded about a professional's work into a score from 0 to 100. Every point can be explained.

## Inputs (all recorded by SkillSetu)

| Fact | Where it comes from |
|---|---|
| Identity checked | An identity document was part of an application a verifier approved. |
| Confirmed skills | Skills a verifier confirmed and nobody revoked (`verification.eligible_skills`). |
| Closed jobs | Bookings with status Closed. |
| Commitments | Jobs the professional accepted and then kept, disputed, cancelled after accepting, or missed (no-show). |
| Reviews | Published reviews only: published once the professional rated the customer, or 48 hours after the review. |
| Review tone | A small lexicon reads each published comment (below). |
| Upheld disputes | Disputes staff resolved in the customer's favour. |

**Never used:** fraud signals (they are unconfirmed), demographics, location history, prices, or anything outside SkillSetu.

## Formula

Each factor gets a share between 0 and 1, multiplied by its maximum points. The score is the rounded sum of the points.

| Factor | Max | Share | Prior (newcomers start neutral) |
|---|---|---|---|
| Identity | 10 | 1 if checked, else 0 | none |
| Skills | 15 | min(confirmed ÷ 3, 1) | none |
| Completion | 25 | (closed + 0.9 × 2) ÷ (commitments + 2) | 2 jobs at 90 % |
| Rating | 30 | (Bayesian mean stars − 1) ÷ 4, where mean = (rating sum + 3.5 × 3) ÷ (reviews + 3) | 3 reviews at 3.5 stars |
| Review tone | 10 | (sum of tones ÷ (comments + 3) + 1) ÷ 2 | 3 neutral comments |
| Disputes | 10 | 1 − 3 × upheld ÷ (closed + 3), at least 0 | 3 clean jobs |

**Review tone** (`sentiment()`):
- Words are matched against positive and negative lists in English, Hinglish and Devanagari Hindi and Marathi.
- A negation within two words before, or one word after, flips the sign. This covers "not good", "अच्छा नहीं" and "चांगले नाही".
- A comment's tone is (positive − negative) ÷ matched words, between −1 and 1. A comment with no known word is skipped.
- It is labelled heuristic everywhere, and it is capped at 10 points because it misses sarcasm and mixed opinions.

## Worked examples (computed with `computeTrust`)

| Professional | Identity | Skills | Completion | Rating | Tone | Disputes | Score |
|---|---|---|---|---|---|---|---|
| Newcomer: identity checked, 1 skill, no jobs | 10 | 5 | 22.5 | 18.8 | 5 | 10 | **71** |
| Proven: 3 skills, 20 of 20 jobs closed, 20 reviews averaging 4.8, 10 comments of tone 0.6, no disputes | 10 | 15 | 24.8 | 27.2 | 7.3 | 10 | **94** |
| Troubled: 2 skills, 10 of 14 commitments closed, 8 reviews averaging 2.75, tones −0.5, −1, 0.5, 2 upheld disputes | 10 | 10 | 18.4 | 14.7 | 4.2 | 5.4 | **63** |

A newcomer is therefore neutral rather than low: below a proven record and above a troubled one.

## When it changes

- `refreshTrust` recomputes the facts after a booking closes, a review is written or published, a customer is rated, a reliability event happens, a verification decision is made or a dispute is resolved. A periodic job also catches up anything missed.
- A new row in `marketplace.trust_snapshots` is written **only when the facts change**, with the factor points, the version and the cause (`initial`, `booking_closed`, `review`, `dispute`, `skills`, `identity`, `reliability` or `method`).
- The professional's dashboard shows the history and "why it changed". The public trust page shows only confirmed public facts.

## Where it is used

- **Matching:** match-v2 uses the score as its trust part (30 of 100 points; docs/MATCHING_ALGORITHM.md).
- **Not used** to approve, reject, suspend or penalise anyone. Those are human decisions with recorded reasons.
