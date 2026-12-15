# Phase C3: AI-04 fraud rules, job and evaluation

**Branch** `pr/phase-c3-fraud-rules` → **base** `pr/phase-c2-ranking-eval`. About 940 changed lines of code, plus about 1,480 lines of generated labels and results.

## What
- **Migration 017** (idempotent, preserving rollback):
  - `marketplace.fraud_signals`, with one open signal per rule, person and scope;
  - `marketplace.fraud_actions`, which is the audit trail;
  - nine `fraud_*` thresholds in `marketplace.settings`;
  - the new unit `percent`.
- **fraud-rules-v1** (`services/api/src/fraud.ts`):
  - rules for urgent-booking bursts, repeated cancellations or no-shows (professional or customer), a bill against the trade median, review pairs, and AI-01 duplicate identity (near-duplicate finding or identical file);
  - the job runs 1 minute after start and then every 10 minutes, on the database clock;
  - after a dismissal, the same events never reopen a signal.
- **Staff API** (super-admin, support and verifier):
  - queue, detail with evidence bookings, and actions (investigate, note, escalate, dismiss, resolve);
  - every action needs a 5–500 character reason;
  - transitions are checked;
  - an escalated signal can be closed only by a super-admin;
  - run-now is for super-admins only.
- **Public settings** no longer return the `fraud_*` thresholds. The overview gains an open-signal count.
- **Evaluation:**
  - `scripts/make_fraud_scenarios.mjs` writes labelled synthetic SQL and labels (committed before any run);
  - `scripts/evaluate_fraud.ts` computes per-rule precision and recall;
  - the generated SQL is git-ignored because it is reproducible.

## Results (synthetic)
- Overall precision 0.761 and recall 0.854; 4 of 81 ordinary people flagged (0.049).
- The bill rule is weakest (precision 0.5).
- Thresholds were not tuned on the set.
- Isolation Forest was not attempted because there is no real data.

## Safety
- No automatic suspension, block or trust change.
- Signals never feed trust-v1.
- Evidence holds counts and record references only.

## Checks run
- `fraud.integration.ts` passes alone and with all nine integration tests (9/9).
- typecheck and lint pass.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
