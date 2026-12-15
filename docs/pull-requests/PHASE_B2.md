# Phase B2: AI-01 in the verification workflow

**Branch** `pr/phase-b2-ai01-review` → **base** `pr/phase-b1-ai01-analyser`. About 870 changed lines.

## What
- **Migration 015** (next free number, idempotent, preserving rollback):
  - `analysis_jobs` gains attempts, next_at, updated_at and last_error;
  - `findings` gains label, details and a heat-map key;
  - new `verification.document_signatures`, sealed with the evidence key.
- **Worker** (`services/api/src/analysis.ts`, every 15 s):
  - takes submitted identity and certificate images;
  - 3 attempts with back-off and a 30 s timeout;
  - PDFs and unreadable images become abstentions;
  - compares identity cards with other professionals' submitted cards;
  - stores the heat map sealed in private storage;
  - writes one finding per evidence and method version, and never changes a case status.
- **Verification API:**
  - the queue is ordered by attention (suspicious, then needs inspection);
  - the detail view returns the label, details and whether a heat map exists;
  - `GET /verification/findings/:id/heatmap` is staff-only, no-store, sandboxed and nosniff.
- **Staff console:**
  - queue tags;
  - findings panel with plain meaning, reasons, near-duplicate "Open that case", on-demand heat map and scores;
  - every decision still needs a written reason.
- **Docs:** `docs/model-cards/AI-01.md`, the AI evaluation report, the traceability AI-01 row, the test report, project state and a demo walkthrough.

## Checks run
- typecheck and lint pass;
- `npm test` 9/9 + 10/10;
- disposable PostGIS integration 7/7 (the new `analysis.integration.ts` uses a fake store and fake AI);
- contract check of the API client against the real AI service (`services/api/test/ai-contract.check.ts`);
- admin build passes;
- 015 applied to the dev database with data kept.

## Not run
A browser test with a real upload: MinIO and ClamAV do not fit in memory next to the stack on the 8 GB laptop. It is planned for Phase I.

## Human-decision guarantees
Findings are `advisory` (database check), `confidence` is null (not calibrated), and the `verification.decide` procedure is unchanged.
