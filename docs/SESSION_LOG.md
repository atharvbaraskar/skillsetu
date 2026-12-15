# Session log

One line when a task starts and "done, commit <sha>" when it ends, so a crashed session can resume.

| Date | Phase | Task | Branch | Result |
|---|---|---|---|---|
| 2026-12-09 | 0 | 0.1 Check PR #36 CI | feat/ui-polish-and-otp | done: all 7 checks green on 4c5c1b4 (changes, node 22, node 24, ai, secrets, containers, ci-gate); waiting for one teammate approval |
| 2026-12-09 | 0 | 0.2 Images built in GitHub Actions, compose.images.yaml | feat/phase-0-stabilise | done, commit 9f4d401 |
| 2026-12-09 | 0 | 0.3 Blind AI-03 set (committed before any run) | feat/phase-0-stabilise | done, commit 99dffbc |
| 2026-12-09 | 0 | 0.5 check-smtp/check-ollama scripts, account+IP rate limits, SUPPORT_EMAIL/PHONE | feat/phase-0-stabilise | done, commit cbdd8be; lint, typecheck, unit 7/7 pass; identity integration test written, not yet run (Docker stuck) |
| 2026-12-09 | 0 | 0.4 Trained comparator problem-ml-v1 and one blind run | feat/phase-0-stabilise | done: lexicon 0.867, ML 0.670, hybrid 0.889; hybrid not shipped (see AI_EVALUATION_REPORT) |
| 2026-12-09 | P | P.1–P.3 Pattern study, code audit, PRODUCT_BLUEPRINT.md v0.1 | feat/phase-0-stabilise | done, waiting for approval; browser audit pass pending Docker |
| 2026-12-10 | 0 | Database-backed checks after Docker restart | feat/phase-0-stabilise | done: integration 2/2, flow 14/14, stack e2e 24/24, axe 12 pages clean; public suite 3/5 (memory, see TEST_REPORT) |
| 2026-12-10 | Q | Q1 consistency pass (formats, status chips, confirm dialogs, retry, tab bar, terminology, buttons) | feat/phase-q-core-product | paused: laptop out of memory; WIP commit 8525641 |
| 2026-12-13 | Q | Q1 resumed after restart: verify 8525641, tab bar, "professional", buttons, inline styles | feat/phase-q-core-product | done, commits 322bd9d 62df0e5 65084b8 506a8c5 0c1a970; typecheck, lint, unit 8+7, flow 14/14, stack e2e 23/24 then fixed (see TEST_REPORT) |
| 2026-12-13 | Q | Q2 catalogue: migrations 008 settings, 009 bands and price cards, API, price card, admin editor | feat/phase-q-core-product | in progress: commits 93ca089 f135240 35fcefe; database tests pending |
| 2026-12-13 | Q | Q3/Q4 booking flow, Book best match (offers, timeouts, reassignment), availability (010), offers (011), slot holds (012) | feat/phase-q-core-product | done: commits e899292 c9f07ac 562a0f9 2487329 6f51db7 4cf193b; integration 4/4, unit 8+10, flow 17/17, booking-flow e2e 4/4; full stack run 27/31 then 4 fixed (see TEST_REPORT) |
| 2026-12-13 | Q | Q5 policies in code: migration 013, cancel terms, lateness, no-show, professional cancel and re-offer, auto-confirm and Payment due, cash recorded, rework, two-way ratings, review edits | feat/phase-q-core-product | done: commits 8cf47ad 08ff1de 0a11b96; integration 5/5, flow 18/18, policies e2e 2/2; full stack run in progress |
| 2026-12-13 | Q | Q6 help centre and help requests: migration 014, tickets API, 12 articles en/hi/mr, requests UI, Get help on bookings and jobs, admin Support tab, customer not available | feat/phase-q-core-product | code done: commits 588f85c a902b2d edaa9d0 48237e8 447050b; typecheck, lint, unit 8+10, markup 1/1, integration 6/6; 014 applied to dev DB (113 bookings kept). Stack e2e run 2: a11y 2, booking-care 2, booking-flow 4, catalogue 2, customer-profile 4, find-ai 4, location 3 passed, then Docker's engine restarted under memory pressure (db and ai exited 255) and navigation/notifications failed; db restarted, data intact. Web build blocked: Windows commit limit (9 GB fixed page file) nearly full |
| 2026-12-15 | B | AI-01 document screening: analyser, tuning on synthetic tuning set, blind set run once, API worker and migration 015, staff findings panel, model card | feat/phase-q-core-product | done: commits 5efcf84 aa37f9c 8e77649 50fedb6 1670c51; AI unit 41/41, integration 7/7, contract check against the real AI service, blind precision 0.960 recall 0.800 |
