# Phase D3: AI-02 in the product (worker, staff video review, rubric, duplicate signal)

**Branch** `pr/phase-d3-video-review` → **base** `pr/phase-d2-video-eval`. About 1,320 changed lines.

## What
- **Migration 018** (preserving rollback: the down file only revokes access, so no rows are dropped):
  - `verification.video_signatures`: sealed keyframe signature per video;
  - `verification.video_reviews`: append-only rubric reviews with marks, note and rubric version;
  - fraud rule check widened with `duplicate_video`.
- **Worker** (`analysis.ts`, `brain.ts`):
  - queued videos go to AI-02 with a 120 s timeout;
  - the signature is compared with other accounts' sealed signatures; a match sets "Suspicious anomaly" with the reason "same footage or scene", and the signature is sealed with the evidence key;
  - unreadable videos are recorded as abstentions;
  - no case status changes.
- **Rubric `video-rubric-v1`** (`rubric.ts`): 5 machine-suggested items plus 5 reviewer-only items, including the safe setup for each trade.
- **Staff routes** (`verification.ts`):
  - `GET /verification/evidence/:id/video-review`;
  - `POST /verification/evidence/:id/video-reviews`: every item and a 5–1000 character note required; the finding must belong to the evidence;
  - `GET /verification/video-agreement`.
- **Fraud rule `duplicate_video`** (AI-04): an advisory, high-severity signal with case links. Nothing is suspended.
- **Staff console:**
  - the video finding summary;
  - **Watch and mark the rubric**: player on a signed link, a timeline picture, click-to-seek moments, near-duplicate cases with **Open that case**, "Trade compatibility: not assessed", the rubric with a required note and earlier reviews;
  - fraud signals for duplicate videos.
- **Web:** four recording tips on the demonstration step in en/hi/mr.
- **Dev tooling:**
  - `scripts/seed-demo-video.ts` (`run-api-host.ps1 -SeedVideo`): three synthetic applicants V0001–V0003, local database only;
  - `EVIDENCE_ENDPOINT`.
- **Docs:** project state, test report, traceability (AI-02 row), demo walkthrough, session log and these PR texts.

## Decisions
- **`EVIDENCE_ENDPOINT`** (default `http://storage:9000`; the host script sets `http://127.0.0.1:9100`). The host-run API could not reach the compose hostname, so every evidence job had failed on the host path. ClamAV's fixed `scanner:3310` gets the same treatment in Phase I.
- **Virus scan skipped for seeded demo clips only.** The seed script refuses non-local databases. Its clips are generated locally, and real uploads still go through the scanner.
- **Rubric marks are exact.** Every key must be present and nothing extra, otherwise 400. The review never changes the case; the skill decision stays a separate human decision with a reason.
- **Shared UI:**
  - Modal gains `wide="xl"` (1040 px) for the player beside the rubric;
  - `.evidence-row` now wraps at ≤ 760 px, which fixes a horizontal overflow at 390 px that predates this phase and affects every evidence list.
- **Accessibility:** the timeline is a labelled picture and the moments list is the keyboard control, because axe flagged the thin timeline segments as too-small targets.

## Checks run
- `npm run typecheck`, `npm run lint` and `npm test` (9/9 + 16/16): pass.
- Integration (disposable PostGIS 16): `node node_modules/tsx/dist/cli.mjs --test --test-concurrency=1 services/api/test/*.integration.ts` gives 10/10, including the new video test:
  - sealed signature;
  - a copy across accounts flagged once;
  - the same owner not compared;
  - roles (403/404);
  - rubric validation;
  - append-only reviews;
  - status unchanged;
  - rollback.
- e2e (stack): `video-review.spec.ts` 1/1 (axe at 1366 and 390 px; no horizontal scroll) and `fraud.spec.ts` 1/1.
- Builds: admin, api and web pass.

## Dev-database note
- Migration 018 applied; existing data kept.
- Three synthetic applicants added and their clips stored in local MinIO.
- One `duplicate_video` signal is open for V0003.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
