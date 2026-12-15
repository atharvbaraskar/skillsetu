# Phase C1: AI-05 trust-v1 and match-v2

**Branch** `pr/phase-c1-trust-match` → **base** `pr/phase-b2-ai01-review`. About 1,070 changed lines.

## What
- **Migration 016** (idempotent, preserving rollback):
  - `marketplace.trust_snapshots`, which stores each factor's points, the version, the cause and the time;
  - `marketplace.dispute_outcomes`.
- **trust-v1** (`services/api/src/trust.ts`):
  - six factors: identity checked 10, confirmed skills 15, completion 25, Bayesian rating 30, review tone 10, upheld disputes 10;
  - newcomer priors;
  - the tone factor is a small en/hi/mr/Hinglish lexicon, labelled heuristic;
  - a snapshot is stored only when the facts change;
  - it is refreshed after closed bookings, reviews, customer ratings, reliability events, verification decisions and dispute outcomes;
  - it never uses fraud signals, demographics or location.
- **match-v2:** the trust part uses the trust-v1 score and the reasons say so. match-v1 is kept for the evaluation.
- **API:**
  - public `GET /professionals/:id/trust` returns public facts only and is cached for 5 minutes;
  - `GET /pro/trust` returns the breakdown, the last change and the history;
  - resolving a dispute takes an `outcome`.
- **Web:**
  - a dashboard trust panel (bars, why it changed, history chart);
  - a public page `/[locale]/professionals/[id]/trust` (share, "not a government certificate", heuristic note, error and 404 states, canonical and hreflang);
  - a trust chip on the profile;
  - en/hi/mr throughout.
- **Admin:** resolving a dispute requires the outcome (customer, professional or shared).

## Checks run
- typecheck and lint pass;
- `npm test` 9/9 + 16/16;
- disposable PostGIS integration with `trust.integration.ts` (all nine integration tests pass together, 9/9, on the later branch);
- e2e: trust 2/2, find-ai 4/4, booking-flow 4/4;
- web and admin builds pass;
- migration 016 applied to the dev database. Meena's score is 72.

## Decisions
- Dispute outcomes are recorded only from now on. Older resolved disputes count as not upheld rather than being guessed.
- The public page shows aggregates only, never review text or dispute details.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
