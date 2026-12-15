# Phase C4: AI-04 fraud console and Phase C docs

**Branch** `pr/phase-c4-fraud-console` → **base** `pr/phase-c3-fraud-rules`. About 680 changed lines.

## What
- **Staff console, Fraud signals page** (`apps/admin/src/Fraud.tsx`):
  - the queue lists escalated signals first, then by severity, with open and closed views;
  - a detail view shows the evidence figures and bookings;
  - duplicate-identity signals have **Open case** links into Verification;
  - actions need a reason, and dismiss and resolve ask for confirmation;
  - the action history is shown;
  - the rules panel shows the thresholds, which a super-admin can change with a reason;
  - Run rules now;
  - loading, empty, error-with-retry and offline states.
- **Bill rule change:** bill outliers are grouped into one signal per professional. The console had shown eight near-identical rows for one demo professional. The evaluation was run once more to confirm identical per-subject figures.
- **Docs:**
  - `docs/model-cards/AI-04.md`;
  - updates to the AI evaluation report, test report, traceability (AI-04, AI-05a, AI-05b), project state, the demo walkthrough and the session log;
  - the PR texts.

## Checks run
- e2e `fraud.spec.ts` 1/1: queue order, advisory notice, reason required, note recorded, axe clean at 1366 and 390 px.
- catalogue 2/2 and trust 2/2.
- Integration 9/9 together.
- typecheck, lint and admin build pass.

## Dev-database note
- The synthetic demo scenarios were inserted into the dev database: 47 "Synthetic …" accounts with @synthetic.skillsetu.invalid emails. They are not in the public directory.
- The per-booking bill signals created before the grouping change were dismissed with a recorded reason. They were not deleted.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
