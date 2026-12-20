# Matching and dispatch algorithm (AI-05, `match-v2`)

Sources:
- `services/api/src/matching.ts`: ranking;
- `services/api/src/dispatch.ts`: eligibility at a given time, offers and re-offers;
- `services/api/src/availability.ts`: schedules.

Tests: `matching.test.ts`, `availability.test.ts`, `dispatch.integration.ts`, `policies.integration.ts`. Evaluation: docs/model-cards/AI-05.md and docs/AI_EVALUATION_REPORT.md.

Matching is deterministic and explainable. **Eligibility is a hard rule decided first.** The score only orders the people who are eligible; it never lets an unverified or unavailable person through.

## 1. Who can appear (eligibility)

A professional is a candidate only if **all** of these hold:

1. **Approved, with a confirmed skill in the requested trade.** A verifier confirmed the skill and nobody revoked it (`marketplace.professional_directory` reads `verification.eligible_skills`). Suspended accounts drop out automatically.
2. **Available.** The profile is set to available.
3. **Within their own service radius.** The great-circle (haversine) distance from the customer's locality centre to the professional's base must be at most their radius. Without a customer location, distance is skipped and shown as unknown.
4. **For a booking at a given time** (`dispatch.eligible`), also:
   - online, for "as soon as possible";
   - or, for a scheduled visit, inside the weekly hours and not on time off;
   - no clash with another accepted job or another customer's slot hold;
   - under the daily job cap (the professional's own, or 6 by default);
   - not the customer themself;
   - not someone who already declined, let the offer expire, cancelled after accepting, or did not arrive for this booking.

The ranking also reports how many candidates were excluded, and why: no skill in the trade, unavailable, or out of area.

## 2. How eligible people are ordered (score out of 100)

| Part | Weight | Value (0–1) |
|---|---|---|
| Skill fit | 40 | requested skills confirmed ÷ requested. If the professional is verified in the trade but not for that skill: 0.35. With no specific skill requested: trade skills confirmed ÷ trade skills. |
| Trust | 30 | trust-v1 score ÷ 100 (docs/TRUST_SCORE_ALGORITHM.md). match-v1 used Bayesian stars ÷ 5. |
| Distance | 20 | 1 − distance ÷ radius; 0.5 when the distance is unknown. |
| Experience | 10 | min(years, 10) ÷ 10. |

- Each part is rounded to whole points and the score is their sum.
- Ties go to the nearer professional, then a stable id order.
- Each result carries its four contributions and plain-language reasons, for example "has every skill your problem needs confirmed by a SkillSetu reviewer", "works about 2.4 km from you, inside their 8 km service area" and "is new on SkillSetu, so they start from a neutral trust score".

### Worked example (computed with `rank`)

A request for tap-washer replacement in Kothrud:

| Candidate | Skill | Trust | Distance | Experience | Score | Note |
|---|---|---|---|---|---|---|
| A: proven, trust 94, 2.4 km of 8 km, 8 years | 40 | 28 | 14 | 8 | **90** | first |
| B: newcomer, trust 71, 0.9 km, 2 years | 40 | 21 | 18 | 2 | **81** | a newcomer still ranks second |
| C: verified plumber, but only for pipe fitting | 14 | 24 | 20 | 10 | **68** | trade verified, skill not |
| D: base outside their 5 km radius | | | | | excluded | out of area |
| E: marked unavailable | | | | | excluded | unavailable |

## 3. Dispatch (offers)

- **Book best match:** the job is offered to the top eligible professional. Each offer lasts 10 minutes for "as soon as possible" and 30 minutes for a scheduled visit, and always closes 15 minutes before the visit.
- If the professional declines or lets the offer expire, the next eligible one is asked, up to 3 offers a round (`max_offers_per_booking`). After that the booking becomes **Unassigned** and the customer can search again for free.
- **Choose a professional:** exactly one offer goes to that person. If it lapses, the customer is offered "Book best match instead".
- A professional who cancels after accepting, does not arrive, or is suspended is never asked again for that booking, and the job is re-offered at once.
- All numbers are staff-editable settings with ranges and an audit trail (Catalogue → Rule settings).
- A database constraint prevents two accepted bookings for one professional at the same time, even if two requests race.

## 4. What it does not do
- It never uses demographics, review text directly (only through trust-v1's capped tone factor) or unconfirmed fraud signals.
- It does not promise the best person in any absolute sense. On a synthetic rubric-labelled set, match-v2 put a suitable professional first in 0.906 of requests (match-v1: 0.828). That difference was not statistically significant, and the labels were developer-written (model card).
