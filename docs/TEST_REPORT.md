# Phase 1 verification on Windows

Tested the foundation on branch `feat/phase-1-foundation-checks`. The implementation commit is `faba912`. Commands below run from the v2 root in Windows PowerShell.

| Check | Executed result |
|---|---|
| Source checks | The source script passed ESLint, seven workspace type checks, browser fixture type checking, five JavaScript tests, Vite/Next/API production builds, Ruff, and two Python HTTP tests. The final browser harness also passed ESLint and TypeScript. |
| Security checks | ESLint security rules and Ruff S rules passed for their configured source paths. npm audit and the Python runtime dependency audit returned success. Gitleaks reported no leaks in the staged implementation. |
| Browser checks | Two Chromium tests passed in 8.5 seconds at 375 × 812. One checked loss and recovery of connectivity in the staff preview. The other checked static reduced-motion feedback, visible keyboard focus and activation of retry using Enter. Earlier attempts exhausted the Windows paging file. The successful run completed before restarting Docker Desktop. |
| Scope | The fixtures render production-built React components and the staff entry point. These results cover foundation behavior. Staging A–J and all five v2 research evaluations are pending. |

```powershell
Set-Location 'C:\Users\Admin\Desktop\skillsetu_v2'
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\check-phase1.ps1
npx.cmd playwright install --only-shell chromium
npx.cmd playwright test
docker --context desktop-linux compose -p skillsetu_v2 ps
```

Expect five passing JavaScript tests, two passing Python tests and two passing browser tests. GitHub Actions also requires both Node matrix jobs, the Python job, the secret scan, the container job and the change report to succeed. Hosted execution and the main branch protection setting require the team's GitHub repository.

On December 7 the admin, web and API images rebuilt successfully. Compose reported all seven services healthy with loopback ports. Web, API and AI returned their health payloads. Admin, web and MinIO readiness returned HTTP 200. The v2 database returned PostGIS 3.5 and Redis returned PONG.

Trivy refreshed its vulnerability database and returned zero HIGH or CRITICAL findings for the running web, admin, API, AI and storage images. The first API scan could not resolve its old image ID. Recreating only the stateless API container from the rebuilt image restored inspectability, readiness and a successful scan.
## Phase 2 public site verification, 8 December 2026

The local PowerShell quality script passed lint, type checks, five JavaScript tests, two Python tests and production builds. npm audit and pip-audit reported no known vulnerabilities. Gitleaks reported no leaks in the staged changes.

Both foundation browser tests passed. All three public browser tests passed against the production Next.js server in 24.7 seconds. The tests requested all 69 sitemap URLs and checked their HTTP status and HTML language, followed an English symptom search to a Marathi trade guide, checked the 404 and offline fallback, and found zero automated axe violations on five mobile page samples. Manual assistive-technology testing and field performance measurements remain outstanding.

All seven hosted jobs passed for implementation commit `190e6bc`, including both Node versions, the Compose smoke tests, image scans and `ci-gate`. [GitHub Actions run](https://github.com/atharvbaraskar/skillsetu/actions/runs/48001028848)

Local Docker Desktop restart succeeded, but Windows could not launch Buildx because system resources were insufficient. The local Phase 2 web image and Compose rollout remain unverified.

On the subsequent retry, the isolated v2 web image built successfully with COMPOSE_PARALLEL_LIMIT=1. Compose reported admin, ai, api, db, redis, storage and web healthy. Requests to /en, /mr/services/plumber and /sitemap.xml returned HTTP 200 from the container on port 3000.

## Phase 3 identity and data foundation

The integration suite created a disposable PostgreSQL 16/PostGIS cluster, applied the migration twice, ran the HTTP identity lifecycle, and exercised down/up while retaining the test account. It checked verified contact requirements, challenge replay, staff origin separation, mandatory TOTP, staff code replay, password-reset revocation, logout, throttling and audit-table permissions. All credentials and contact fixtures were generated for the run.

Before local migration, a custom-format v2 backup was saved under the Windows user profile outside Git. A separate restore database accepted the backup with pg_restore --exit-on-error and reported PostGIS 3.5. The migrator completed and the restricted API /ready endpoint returned HTTP 200. Local delivery uses a test mailbox. Staging delivery, cross-device provider performance and production hardening remain open.

Windows Chromium passed both foundation browser tests and all four public tests, including the account form and Marathi account page. The Windows Next.js build initially exhausted memory. A single prerender worker completed all 78 generated pages. All seven hosted jobs passed at e495283, including the real PostGIS integration scenario on Node 22 and 24.


## Phase 4 professional onboarding

Both real PostGIS integration scenarios passed locally. The onboarding scenario exercised stale draft writes, invalid signatures, infected and unavailable scanner responses using a test adapter, per-skill video requirements, session-bound grants, rejection of another professional and finance access, restricted reviewer access before submission, resubmission, durable jobs and preserving rollback. A custom-format v2 database backup was saved outside Git before migration. The local scanner and private bucket setup started successfully.

The live Chromium flow passed against local Compose. It signed in with verified synthetic contacts, saved a professional draft, uploaded photo and ID fixtures plus a generated MP4 through ClamAV and MinIO, downloaded matching document bytes through a signed session-bound path, received HTTP 403 for anonymous object access and reloaded the Submitted case. The first test attempts exposed an ambiguous checkbox selector during step changes and an intermittently overlong synthetic phone fixture. Both were corrected before the successful rerun.

## UI alignment and marketplace slice, 9 December 2026

These checks ran in a Linux container with PostgreSQL 16 and PostGIS 3. They have not yet been rerun on the Windows Docker stack.

| Check | Result |
|---|---|
| `npm run lint` | 0 errors, 0 warnings |
| `npm run typecheck` | passed (all workspaces and tests) |
| `npm test` | contracts 1/1; API health and matching 5/5 |
| Identity and onboarding PostGIS integration suites | 2/2 passed with migration 004 present, including the preserving rollbacks |
| `tests/marketplace/flow.mjs` against a live API, AI service and demo seed | 14/14: Marathi and English interpretation, locality hint, eligible-only ranking, pending applicant excluded, visitor booking refused, idempotent booking, double-booking refused, address hidden before acceptance, role isolation, wrong start code refused, extra work blocks payment until approved, payment closes the job, one review only, invalid transition refused |
| AI service | 12/12 unit tests; ruff and ruff S clean; held-out top-1 0.917 and top-3 0.979 (48 cases) |
| Public Playwright suite | 5/5, including axe WCAG 2.2 AA on 8 pages at 390 px width |
| Staff preview Playwright suite | 2/2 |
| Builds | Next.js (96 static pages) and Vite admin build both succeeded |

With the AI service stopped, `/market/interpret` returned `available:false` and the trade list. The page then falls back to manual trade selection.

## UI polish, OTP and booking care on Windows, 9 December 2026 (feat/ui-polish-and-otp)

Setup: an 8 GB Windows laptop. PostgreSQL/PostGIS and the AI service ran in Docker. The API, web and staff apps ran on the host (DEMO_SCRIPT.md §1b). Chromium ran via Playwright.

| Check | Result |
|---|---|
| `npm run lint`, `npm run typecheck`, `npm test` at debc6d6 | All exited 0 |
| AI unit tests (`services/ai/.venv`, Python 3.13) | 28/28; ruff and ruff S clean |
| AI evaluation | Development 1.000/1.000, held-out 0.958/0.979, round 2 1.000/1.000 (top-1/top-3). Caveats in AI_EVALUATION_REPORT.md. |
| Public suite (`playwright.public.config.ts`) at 8f01f04 | 5/5, including axe WCAG 2.2 AA on 11 pages at 390 px |
| `tests/e2e/find-ai.spec.ts` | 4/4: motor search in English, Hindi and Marathi; gibberish; localhost redirect |
| Stack specs at their own commits | location 3, otp 2, profile 3, customer-profile 3, notifications 4, booking-care 2. Each passed when its item was committed. |
| Full stack run, all specs together | 14 passed, 2 failed, 1 flaky (17 tests). All failures were HTTP 429 from the per-IP sign-in and request limits. The fixes were saved test sessions, 429-aware retries and `scripts/run-e2e-stack.sh` running one file at a time. See the reruns below. |
| `tests/e2e/a11y-signed-in.spec.ts` (after the Docker restart) | 2/2: zero axe violations on the customer profile, bookings and notification panel, and the professional overview, jobs and profile pages, in en, hi and mr at 390 px |
| Full stack rerun (`scripts/run-e2e-stack.sh`), first attempt | 23 passed, 1 flaky: the booking-care journey passed only on retry. Rerun alone with no retries it failed 1 time in 3: after a reload the customer saw "Sign in with a customer account". |
| Full stack rerun after the session fix | **24/24 passed with no retries needed** (9 min 33 s with 61 s pauses between files) |

**Bugs found and fixed:**

- **Reschedule (found by tests).** The time input had `step=900` with a minimum that was not on a 15-minute boundary, so the browser silently refused to submit.
- **Find page (found by tests).** Trade names showed in English on the Hindi and Marathi pages. The motor sentence returned no trade, and gibberish left no way forward.
- **Accessibility (found by axe).**
  - The area button's spoken name did not contain its visible text.
  - The professional cards' "View & book" button had the same problem.
  - Rating text had 3.9:1 contrast against white.
  - These issues showed only on the server at port 3000. The public suite's server origin is not on the API allowlist, so its home page never loads the professional cards.
- **Session (found by the flaky test).** Any failure of `/me` cleared the signed-in account on screen. That included a 429 from the per-IP limit (19 in the API log), a 503 or a network error. `session.tsx` now signs out only on 401/403 and retries other failures for about 9 s. A new test fakes a 429 and a 503 and expects the customer to stay signed in, then fakes a 401 and expects the sign-in prompt.
- **Pre-existing test fragility.** For about 400 ms during load the home page contains a hidden second copy of the search form: React's streaming placeholder from `loading.tsx`. The test now uses role queries, which skip hidden elements.

**Environment failures:**

- Browser tests crashed several times on low memory: `ERR_INSUFFICIENT_RESOURCES` and Windows exit code 0xC0000409. A 300 MB `NODE_OPTIONS` heap limit also killed the Playwright runner itself. The axe test now opens a fresh tab per page.
- At the end of the audit the database container stopped answering. Every API request took 10 s and returned 503, and Postgres logged statement timeouts on `throttle` and `sessions`. `pg_isready`, `docker compose restart db` and `docker kill` all hung. The fix was a full Docker Desktop and WSL restart, done by the user. Postgres then ran crash recovery from its write-ahead log and reported a clean redo. The data was intact: 46 accounts, 12 professional profiles, 45 bookings, 3 addresses and 7 problem reports.

## Phase 0 stabilisation, 9 December 2026 (feat/phase-0-stabilise)

Run on the 8 GB Windows development laptop unless noted.

| Check | Command | Result |
|---|---|---|
| PR #36 CI | GitHub Actions on `4c5c1b4` | 7/7 checks green |
| Image build | `.github/workflows/images.yml` on `9f4d401`, `99dffbc`, `cbdd8be` | success; api, web, admin and ai pull anonymously from GHCR (HTTP 200 on the manifest) |
| Compose override | `docker compose -f compose.yaml -f compose.images.yaml config --images` | resolves the four ghcr.io images |
| Lint | `npm run lint` | 0 warnings |
| Typecheck | `npm run typecheck` | exit 0 |
| Node unit tests | `npm test` | 7/7 API, plus the workspace suites |
| AI unit tests | `python -m unittest discover -s tests` (services/ai) | 30/30 |
| AI lint and audit | `ruff check app tests`, `ruff check --select S app`, `pip_audit -r requirements-dev-lock.txt` | clean; no known vulnerabilities |
| AI-03 blind run (once) | `python -m app.compare data/problems_blind_v1.jsonl` | see AI_EVALUATION_REPORT; raw output in `docs/test-output/ai03-blind-v1.json` |

After restarting Docker Desktop on 10 December 2026:

| Check | Command | Result |
|---|---|---|
| Identity and onboarding integration, including the new rate-limit case | `node node_modules/tsx/dist/cli.mjs --test --test-concurrency=1 services/api/test/identity.integration.ts services/api/test/onboarding.integration.ts` on a disposable PostGIS | 2/2 pass |
| Marketplace flow | `node tests/marketplace/flow.mjs` | 14/14 PASS |
| Full-stack browser suite | `sh scripts/run-e2e-stack.sh` | 24/24 pass, no retries |
| Contact page | Playwright check at 1366 and 390 px, en/hi/mr | "Support contact coming soon" box correct in all six cases |
| Accessibility (axe WCAG 2.2 AA, 390 px) | axe on 12 public pages, including /en/contact, against `next start` on ports 3000 and 55176 | 0 violations; about 1 s per page |
| Public Playwright suite | `npx playwright test -c playwright.public.config.ts` | **3/5 pass, 2 fail, environment failure.** The axe test timed out three times inside `page.evaluate`, and a screenshot failed with "Unable to capture screenshot". Only 1.1 GB of 7.9 GB RAM was free, partly because a database container from an unrelated project was running. The same pages scanned clean outside the runner (row above). CI is the authoritative run. |

## Phase Q, steps Q1 and Q2 (in progress), 13 December 2026 (feat/phase-q-core-product)

Windows host, Postgres and AI in Docker; API, web and admin on the host. All numbers below are from runs on this date.

| Check | Command | Result |
|---|---|---|
| Lint | `npm run lint` | 0 warnings |
| Typecheck | `npm run typecheck` | pass |
| Unit (contracts, formats, markup guard) | `npm test` | 8/8, then API 7/7 |
| Database integration (disposable PostGIS 16-3.5) | `node node_modules/tsx/dist/cli.mjs --test --test-concurrency=1 services/api/test/identity.integration.ts services/api/test/onboarding.integration.ts services/api/test/catalogue.integration.ts` | 3/3 (new: catalogue, settings, audit, band rule, replay keeps edits) |
| Booking flow | `node tests/marketplace/flow.mjs` | 14/14 PASS |
| Full-stack browser suite | `sh scripts/run-e2e-stack.sh` | 27/27 on build 506a8c5 (a11y 2, booking-care 2, customer-profile 4, find-ai 4, location 3, navigation 3, notifications 4, otp 2, profile 3) |
| Price card and staff catalogue | `npx playwright test -c playwright.stack.config.ts tests/e2e/catalogue.spec.ts` | 2/2; axe clean in en/hi/mr at 1366 and 390 px and on the console page |

Failures found and fixed during these runs:
- First suite run, 23/24: `customer-profile` "rate limit or server error on /me" failed once, then passed on retry. The session waited 1.5 s then 3 s after a 429 and a 503, so the name appeared about 4.6 s later, against a 5 s check. Retries now wait 1 s then 2 s, and the check waits up to 10 s.
- axe `label-content-name-mismatch` on the header profile link at 1366 px: the screen-reader name did not contain the visible first name. Fixed; the 390 px suite had not covered it.
- Booking and job filter chips were English on hi/mr pages. Fixed.
- The inline-style clean-up (65084b8) left seven tags written as `<div> className="…"`, which printed those words on five pages. Type check and lint cannot see this. Repaired in 0c1a970; `tests/markup.test.mjs` now fails on it (it reports 8 lines on the broken version).
- A new `.field` input rule clashed with the existing `.field` label wrapper. Renamed to `.input-sm`.
- Three demo professionals had visit charges above the first draft of the bands. The bands for plumbing (₹149–349), AC and masonry (₹199–499) were widened; 0 professionals are now outside a band.

Not yet run for this step: the public Playwright suite (`playwright.public.config.ts`), which last failed for lack of memory.

## Phase Q core product, 15 December 2026 (feat/phase-q-core-product)

All commands from the repo root in Git Bash on the 8 GB development laptop, with the database and AI in Docker and the API, web and admin on the host.

| Check | Command | Result |
|---|---|---|
| Types | `NODE_OPTIONS=--max-old-space-size=1536 npm run typecheck` | pass, all workspaces |
| Lint | `npm run lint` | pass, 0 warnings |
| Unit | `npm test` | 9/9 root (contracts, format, markup, content) + 10/10 API |
| Integration (disposable PostGIS) | `node node_modules/tsx/dist/cli.mjs --test --test-concurrency=1 services/api/test/{identity,onboarding,catalogue,dispatch,policies,tickets}.integration.ts` | 6/6 files pass (fake clock for offers, timeouts, lateness, no-show, auto-confirm, help-request due times, customer not available) |
| Marketplace flow | `node tests/marketplace/flow.mjs` | 18/18 steps pass |
| Browser, full stack | `sh scripts/run-e2e-stack.sh` | 37/37 pass in 13 files: a11y 2, booking-care 2, booking-flow 4, catalogue 2, customer-profile 4, find-ai 4, help 2, location 3, navigation 3, notifications 4, otp 2, policies 2, profile 3. axe (WCAG 2.2 AA tags) clean on every page the specs open; 390 px and 1366 px in en/hi/mr where the specs cover them |
| Area pages | `curl` on `/mr/pune/kothrud/plumber`, `/en/pune/nowhere`, `/en/pune/kothrud/nothing` | 200, 404, 404; sitemap lists 810 URLs |

**Failures found and fixed during the phase:** "Search again" did not exclude a professional who failed to arrive (caught by the policies integration test); the bell badge read "9+" while its name said 21 (axe label-content mismatch); notifications e2e booked outside the professional's radius; area pages returned 404 under the locale layout's `dynamicParams=false`, then soft 404s for unknown areas (fixed with `proxy.ts`).

**Environment incidents (not code):** on 13 December Docker's engine restarted under memory pressure during an e2e run (database exited 255; data intact: 113 bookings, 66 accounts) and a web build failed on the Windows commit limit; both runs were repeated after restarting.

## Phase B: AI-01 document screening, 15 December 2026 (feat/phase-q-core-product)

Commands run from the repository root in Git Bash on the 8 GB laptop.

| Check | Command | Result |
|---|---|---|
| Types | `NODE_OPTIONS=--max-old-space-size=1536 npm run typecheck` | pass |
| Lint | `npm run lint` and `services/ai/.venv/Scripts/python.exe -m ruff check app tests` | pass, 0 warnings |
| Unit (JS) | `npm test` | 9/9 root + 10/10 API |
| Unit (AI) | `cd services/ai && python -m unittest discover -s tests` | 41/41, including 11 AI-01 tests: clean photo, never "genuine"/"fake", blur, dark and low resolution, pasted noise-free patch, copied region, EXIF editor tag, non-images and GIF refused, re-photographed card matches, different card does not, 180° turn matches, endpoints |
| Integration (disposable PostGIS) | `node node_modules/tsx/dist/cli.mjs --test --test-concurrency=1 services/api/test/{analysis,catalogue,dispatch,identity,onboarding,policies,tickets}.integration.ts` | 7/7. The new analysis test uses a fake store and fake AI and covers: clean finding, sealed signature and heat map, near duplicate across professionals → Suspicious anomaly with the case still Submitted, 3 retries then Failed with no finding, unreadable image and PDF recorded as abstentions (the PDF never reaches the AI), queue order, staff-only no-store heat map (professional 403, unknown 404), preserving rollback of 015 |
| Real AI contract | AI on the host (`python -m uvicorn app.main:app --port 8100`), then `node node_modules/tsx/dist/cli.mjs services/api/test/ai-contract.check.ts` | The API's zod schema accepts the real responses. The pasted-text card is "Suspicious anomaly" (noise_inconsistency). The duplicate matches its source card at 0.089 and not the other card. Heat map 63,688 bytes |
| AI-01 evaluation | `cd services/ai && python -m app.evaluate_documents --set tune` and `--set blind` (blind once) | Synthetic results, see AI_EVALUATION_REPORT.md: blind precision 0.960, recall 0.800, F1 0.873, clean FPR 0.008, p95 1146 ms |
| Admin build | `npm run build --workspace @skillsetu/admin` | pass |
| Dev database | `scripts/run-api-host.ps1 -Migrate` | 015 applied; 128 bookings kept; 4 earlier analysis jobs pending |

**Failures found and fixed:**
- First tuning run: every image came out "Suspicious anomaly" (precision 0.355). Whole-image hashes and ELA did not separate the classes. Replaced with the noise, copy-move and card-signature checks.
- The noise check skipped bright paper because its range test treated a mean above 235 as clipped. It now tests real clipping.
- A 180° turn did not match because the perspective warp mapped corners to pixel edges rather than centres.
- The unit test for "fake" searched base64 data.
- The 1 MB heat map became a 65 KB block-averaged JPEG.

**Not run in this phase:** a browser test of the findings panel with a real upload. This needs MinIO and ClamAV, which do not fit in memory next to the rest of the stack. It is planned for Phase I. The Docker image change (python:3.13-slim) is built in CI, not on this laptop.

## Phase C: AI-05 trust and ranking, AI-04 fraud signals, 15 December 2026 (feat/phase-c-trust-fraud)

Commands run from the repository root in Git Bash on the 8 GB laptop.

| Check | Command | Result |
|---|---|---|
| Types | `NODE_OPTIONS=--max-old-space-size=1536 npm run typecheck` | pass |
| Lint | `npm run lint` | pass, 0 warnings |
| Unit (JS) | `npm test` | 9/9 root + 16/16 API (adds 6 tests: factors add up and stay within their maximum, newcomer neutral between a poor and a proven record, upheld dispute lowers only its factor, identity counts only after a reviewer check, tone lexicon in en/hi/mr/Hinglish with negation, match-v2 uses trust-v1 while match-v1 still ranks by stars) |
| Integration (disposable PostGIS 16, all nine in one database) | `node node_modules/tsx/dist/cli.mjs --test --test-concurrency=1 services/api/test/*.integration.ts` | 9/9. **trust**: neutral first snapshot, no duplicate snapshot, identity +10, refresh after reviews, why it changed, unpublished review ignored, dispute outcome validation and effect, public page keys only, 404s, customer 403 on /pro/trust, preserving rollback of 016. **fraud**: burst and cancellation rules, second run adds nothing, staff-only queue (customer and finance 403), thresholds hidden from public settings, evidence bookings, reason required (400), checked transitions (409), escalated needs a super-admin (403), full action trail, accounts still enabled, a dismissed signal stays closed until newer events, run-now super-admin only, threshold change in range only, preserving rollback of 017 |
| Ranking evaluation | `node node_modules/tsx/dist/cli.mjs scripts/evaluate_ranking.ts` | Synthetic, 64 requests: NDCG@3 distance-only 0.710, skill-only 0.733, match-v1 0.779, match-v2 0.787 (vs match-v1 +0.007, 95 % CI −0.016 to 0.032). See model-cards/AI-05.md |
| Fraud evaluation (disposable PostGIS) | apply `fraud_scenarios_eval.sql`, then `node node_modules/tsx/dist/cli.mjs scripts/evaluate_fraud.ts eval` as the runtime role | Synthetic, 41 fraud subjects: precision 0.761, recall 0.854, ordinary false alarms 0.049, detection 32 ms. Run once, then once more after the per-professional grouping change (identical per-rule figures). See model-cards/AI-04.md |
| Browser (stack) | `npx playwright test -c playwright.stack.config.ts tests/e2e/<spec>` | trust 2/2, find-ai 4/4, booking-flow 4/4, catalogue 2/2, fraud 1/1 (queue order, advisory notice, reason needed, note recorded, axe clean at 1366 and 390 px) |
| Builds | `npm run build --workspace @skillsetu/web`, `--workspace @skillsetu/admin`, `--workspace @skillsetu/api` | pass |
| Dev database | `scripts/run-api-host.ps1 -Migrate` | 016 and 017 applied; existing 130 bookings kept; synthetic demo fraud scenarios added (47 accounts, inserts only) |

**Failures found and fixed:**
- The fraud test missed a signal. The job compared database timestamps with the API host's clock, and events stamped a moment earlier fell outside the window. The job and staff actions now use database time.
- The fraud test assumed an empty database and failed when run after the other eight tests. It now counts only its own people.
- The console showed one bill signal per booking: a demo professional had eight near-identical rows. Bill outliers are now grouped per professional.
- Browser test: the note text repeated across runs, and the "Close" button name clashed with the modal's close icon.
- ESLint object-injection warnings in fraud.ts were replaced with Map and entries code.

**Not run in this phase:** the full stack browser suite (only the specs above); real-world validation of either AI-04 or AI-05.

## Phase D: AI-02 skill-video review assistant, 16 December 2026 (feat/phase-d-video)

Commands run from the repository root in Git Bash on the 8 GB laptop. AI commands run from `services/ai` with its venv.

| Check | Command | Result |
|---|---|---|
| AI lint and security lint | `python -m ruff check app tests` and `python -m ruff check --select S app ../../scripts` | pass (after fixes below) |
| AI unit | `python -m unittest discover -s tests` | 53/53 (adds 12 video tests on generated textured clips: clear demo is "No obvious anomaly", skill never judged, dark is insufficient, short and idle need inspection, still picture flagged, non-video refused, cropped copy matches while another bench does not, bad signature refused, endpoint 413/422 paths, `/v1/models` lists AI-02) |
| AI-02 evaluation | `python -m app.evaluate_video --set tune`, `--set tune2`, `--set blind` (once, video-v1), `--set blind2` (once, video-v2) | tune 29/29, tune2 27/27, blind v1 34/36 with copies 1/3, **blind v2 37/37 with copies 4/4 and 0/662 false pairs**. Median 662 ms per clip on blind v2. See model-cards/AI-02.md |
| Types | `NODE_OPTIONS=--max-old-space-size=1536 npm run typecheck` | pass |
| Lint | `npm run lint` | pass, 0 warnings |
| Unit (JS) | `npm test` | 9/9 root + 16/16 API |
| Integration (disposable PostGIS 16, all ten in one database) | `node node_modules/tsx/dist/cli.mjs --test --test-concurrency=1 services/api/test/*.integration.ts` | 10/10. **video**: queued video analysed with a fake AI; finding advisory with method version; signature sealed (not plaintext); a second account's copy is flagged "Suspicious anomaly" and raises one `duplicate_video` signal; the same owner's re-upload is not compared; an unreadable video is an abstention; applicant, other professional and finance 403, unknown evidence 404; rubric validation (missing, extra, invalid marks, short note, wrong finding: 400); a saved review keeps every earlier review; agreement counts; case status unchanged; preserving rollback of 018 |
| Browser (stack, seeded V0001–V0003) | `npx playwright test -c playwright.stack.config.ts tests/e2e/video-review.spec.ts` | 1/1: V0003 is "Suspicious: check first"; finding reads "advisory, does not judge skill"; duplicate section and "Trade compatibility: not assessed" shown; the video loads; clicking a moment seeks to it; rubric needs every item; review saved with toast; axe clean at 1366 and 390 px; no horizontal scroll at 390 px |
| Regression | `npx playwright test -c playwright.stack.config.ts tests/e2e/fraud.spec.ts` | 1/1 |
| Builds | `npm run build --workspace @skillsetu/admin`, `--workspace @skillsetu/api`, web `next build` | pass; tips found in the built web bundle in en/hi/mr |
| Dev database | `scripts/run-api-host.ps1 -Migrate -SeedVideo` | 018 applied, existing data kept. Worker results: V0001 No obvious anomaly, V0002 Needs manual inspection (work area clear 65 %), V0003 Suspicious anomaly (duplicate of V0001, 38 % of keyframes) with an open `duplicate_video` signal. Two older 1,330-byte fixture "videos" were recorded as Insufficient quality |

**Failures found and fixed:**
- The first duplicate signature (frame difference hashes) missed cropped copies and matched look-alike benches. It was replaced by still-scene ORB keyframes.
- ORB then matched the drawn hand shared by every clip, so moving parts are masked.
- Camera shake was over-counted on featureless frames.
- An idle clip was flagged as a loop on blind v1. The fix was made on tune2 only, and a fresh blind v2 was run (protocol in BLIND_SET.md).
- The generator ran out of memory three times: good-clip frames now spill to memory-mapped files, and the tuning set was regenerated and confirmed byte-identical.
- NumPy booleans were not JSON-serialisable.
- The host-run API could not reach `storage:9000`, so every evidence job failed: added `EVIDENCE_ENDPOINT`.
- axe flagged small timeline buttons: the timeline is now a labelled picture, and the moments list is the control.
- The review modal was too narrow: added an extra-wide size.
- Evidence rows overflowed at 390 px. This bug predates the phase (shared CSS); they now wrap.
- ruff RUF046, PLR0124, I001 and S311. The S311 failure in `make_synthetic_ids.py` predates this phase; the seeded RNG is marked deliberate.

**Not run in this phase:**
- consented real clips (none exist);
- reviewer agreement or review time (no real reviews);
- the full stack browser suite (only the specs above);
- the AI Docker image (built in CI).

## Phase E: earnings, job history and live tracking, 16 December 2026 (feat/phase-e-earnings-tracking)

Commands run from the repository root in Git Bash on the 8 GB laptop.

| Check | Command | Result |
|---|---|---|
| Types | `NODE_OPTIONS=--max-old-space-size=1536 npm run typecheck` | pass |
| Lint | `npm run lint` | pass, 0 warnings |
| Unit (JS) | `npm test` | 9/9 root + 16/16 API |
| Integration (disposable PostGIS 16, all eleven in one database) | `node node_modules/tsx/dist/cli.mjs --test --test-concurrency=1 services/api/test/*.integration.ts` | 11/11. **tracking**: no point before "On my way"; invalid latitude 400; one point per 4 s (429); another professional and a customer cannot post; only the booking's customer and professional can read the track or stream (other customer, other professional and support get 404); first point on the timeline; simulated travel refused without DEMO_TOOLS; the stream sends simulated points as they arrive and ends at "Arrived"; the simulation stops at arrival; no point accepted or shown after the job starts (a late stream sends `track` then `end`); 24-hour purge keeps a 23-hour point; location jumps (two separate jumps flag with count 2; one accurate spike, 900 m accuracy and simulated points do not; no coordinates in the evidence; account still enabled); earnings by week and month from Closed only (approved and included items only), waiting and disputed separate, commission 0, bad period 400, customer 403; history with the 48-hour review publish rule and the average; rollback deletes the points and keeps the bookings, and re-applying works |
| Browser (stack) | `npx playwright test -c playwright.stack.config.ts tests/e2e/<spec>` | tracking 1/1: consent dialog; device location from the browser; customer live map with the straight-line estimate, the "Live from the professional's phone" label and OpenStreetMap attribution (tiles stubbed); axe clean at 390 px, no horizontal scroll; "Simulate travel (demo)" reaches the open map labelled simulated; Arrived removes the map and refuses points; Earnings (table view 12 rows, By month), axe clean at 390 and 1366 px; Hindi job history; header fits 1024 px. booking-care 2/2 (consent dialog, then going without sharing); navigation 3/3 |
| Builds | `npm run build --workspace @skillsetu/api`, web `next build` | pass |
| Dev database | `scripts/run-api-host.ps1 -Migrate` | 019 applied; 291 bookings and 120 accounts kept |

**Failures found and fixed:**
- Re-applying the migrations failed after the rollback test. 011 and 017 re-created a status check and a unit check with older lists on every `up`. This bug predates Phase E: any database with a PaymentDue booking could not migrate. Both lists now match the newest.
- The live map stayed on "Loading". Leaflet attaches layers only to a map with a view, and the redraw read the bounds of an unattached circle. The view is now set at creation, and the bounds are computed from the radius.
- booking-care then timed out. Every booking card opened its own stream, including cancelled ones; the per-account stream cap (4) answered 429 and the rate limit then blocked `/me`. Streams now open only for a booking that is On the way.
- A single accurate GPS spike would have counted as two jumps and flagged an honest professional. Back-to-back jumps are now one event.
- Lint: an object-injection warning (`.at()`) and an unknown rule in a directive.

**Not run in this phase:** the full stack browser suite (only the specs above); real phone GPS on the road; a labelled evaluation of the location-jump rule; the fraud evaluation set (it has no location points, so its figures cannot change).

## Phase F: voice input, booking chat and help assistant, 16 December 2026 (feat/phase-f-voice-chat)

Commands run from the repository root in Git Bash on the 8 GB laptop.

| Check | Command | Result |
|---|---|---|
| Types | `NODE_OPTIONS=--max-old-space-size=1536 npm run typecheck` | pass |
| Lint | `npm run lint` | pass, 0 warnings |
| Unit (JS) | `npm test` | 9/9 root + 19/19 API (new `chat-help.test.ts`: 10 masked and 5 kept contact cases; 22 help questions route to the intended topic, refusal or safety answer; rewording accepted or rejected on 8 cases) |
| Unit (AI) | `cd services/ai && .venv/Scripts/python.exe -m unittest discover -s tests` | 58/58 (new `test_help.py`: endpoint off without a model, input validation, a faithful rewording kept, changed numbers, short, long and empty replies rejected, unreachable model) |
| AI lint | `ruff check app tests`, `ruff check --select S app ../../scripts`, `compileall -q app` | pass |
| Integration (disposable PostGIS 16, all twelve in one database) | `node node_modules/tsx/dist/cli.mjs --test --test-concurrency=1 services/api/test/*.integration.ts` | 12/12. **chat**: a Requested booking has no chat (`chat_closed`); outsiders 404 and staff 403 on the party routes; blank and over-1,000-character messages 400; phone, e-mail and UPI ID masked in the stored row (checked directly in the database); unread count, then read; `after` returns only newer messages; partner shown by first name to the professional; rate limit at a lowered setting (429); support refused before a dispute (`chat_private`), allowed during it, verifier 403; two reads, two log rows, one timeline event; both sides can write during a dispute; Closed is read-only; a reassigned job hides the earlier conversation from both the old and the new professional; **help assistant** signed out in three languages, live setting number filled, medical and legal refusals, gas leak gets safety, nonsense gets the fallback; rewording used only when faithful and never asked for safety or refusals; rollback keeps every message and access row, and re-applying works |
| Browser (stack) | `npx playwright test -c playwright.stack.config.ts tests/e2e/chat-help.spec.ts` | 2/2. No Messages button before acceptance; customer's phone number shown as "[phone hidden]" with the toast; axe clean at 390 px, no horizontal scroll; the professional sees "Messages, 1 unread", replies with Enter, and the customer's open chat shows the reply by polling; Hindi labels and axe clean; after start, completion and a dispute, staff confirm, read all three messages, the customer's history shows "Support read the chat for the dispute", and the synthetic dispute is resolved. Microphone with a stubbed recogniser on the Marathi Find page fills the box and uses `mr-IN`; a browser without the API shows the polite note; help assistant chips, a medical refusal, a UPI answer, axe clean at 390 px, and a Hindi gas question gets "पहले सुरक्षा" and 112 |
| Regression (stack) | same, with `find-ai`, `help`, `booking-flow`, `navigation`, `booking-care`, `tracking` | 6/6, 7/7 and 3/3 |
| Builds | `npm run build --workspace @skillsetu/api`, web `next build`, admin `vite build` | pass |
| Dev database | `scripts/run-api-host.ps1 -Migrate` | 020 applied; 291 bookings and 120 accounts kept |

**Failures found and fixed:**
- The UPI pattern missed an ID followed by a full stop ("asha@okaxis.").
- Lint flagged the e-mail and phone patterns (nested repetition) and three object lookups. The patterns were rewritten without nesting (an e-mail's trailing full stop is put back); the lookups now use `.at()` and a Map.
- The integration test first moved a booking straight to Disputed, which the transition trigger rightly refused.
- axe flagged `listitem`: a list given `role="log"` loses its list semantics. The chat and assistant logs are now `div` containers.

**Not run in this phase:**
- real speech recognition on a phone (the test machine has no microphone; the recogniser is stubbed);
- rewording with a real Ollama model (not installed);
- the full stack browser suite (only the specs above);
- the AI Docker image (built in CI).

## Phase G: payments, receipts and payouts, 18 December 2026 (feat/phase-g-payments)

Commands run from the repository root in Git Bash on the 8 GB laptop.

| Check | Command | Result |
|---|---|---|
| Types | `NODE_OPTIONS=--max-old-space-size=1536 npm run typecheck` | pass |
| Lint | `npm run lint` | pass, 0 warnings |
| Unit (JS) | `npm test` | 9/9 root + 19/19 API |
| Integration (disposable PostGIS 16, all thirteen in one database) | `node node_modules/tsx/dist/cli.mjs --test --test-concurrency=1 services/api/test/*.integration.ts` | 13/13. **payments** (against a local stand-in for Razorpay's API; no keys, no internet): a live key is refused; config offers online and retires the demo button; `upi-simulated` refused (`use_online_payment`); the platform fee is a booking-time snapshot (₹10 kept after the setting returns to 0) and is in the total; order refused while extra work is pending, for another customer (404), for the professional (403) and with a client amount (400); a second tap reuses the open order; wrong signature 400, amount mismatch 409, an authorised payment is captured once and closes the booking with method `razorpay`; re-verify answers `already_settled`; ledger row = bill minus fee, fee separate, `online`; webhook bad signature 400, repeat event `duplicate`, wrong amount `amount_mismatch`, webhook-only settlement closes a booking, unknown order, `payment.failed` marks the order Failed; no payer contact stored; cash still works (`cash` ledger row); receipts: outsider 404, unpaid 409, number format, approved lines only (declined line absent, Devanagari label kept), fee, total and payment id, same number for both sides, PDF starts `%PDF-` with the number in the file name, finance and support can read; payouts: support and customer 403, owed = online jobs only, prepare, second prepare `payout_pending`, reason required (400), mark paid with reference, decided twice `payout_state`, nothing owed afterwards, cancel returns jobs to owed; audit rows `payout_prepared`, `payout_marked_paid`, `payout_prepared`, `payout_cancelled`; without keys the config shows the demo button; rollback keeps receipts and revokes access, re-apply does not duplicate ledger rows. |
| Browser (stack) | `npx playwright test -c playwright.stack.config.ts tests/e2e/payments.spec.ts` | 2/2 (run without keys: demo path). Pay with UPI (demo), toast, Closed; receipt download named `SkillSetu-receipt-<ref>.pdf` starting `%PDF-`; receipt JSON number format; Hindi label; axe clean at 390 px on bookings and professional Earnings (Payouts panel); receipt in Job history; staff Payouts page with "No real money moves", owed and payouts sections, axe clean at 1366 px; staff receipt download from Bookings → Closed; 390 px screenshots. |
| Regression (stack) | same, with `policies`, `tracking`, `booking-flow`, `a11y-signed-in`, `fraud` | 10/10 |
| Builds | `npm run build --workspace @skillsetu/api`, web `next build`, admin `vite build` | pass |
| Receipt rendering | sample PDFs rendered to PNG (PyMuPDF, scratch only) and inspected | Latin, ₹ and Devanagari (Hindi and Marathi conjuncts) render; one page |
| Dev database | `scripts/run-api-host.ps1 -Migrate` | 021 applied; 299 bookings and 121 accounts kept; 130 ledger rows backfilled (cash 120, simulated 9, unpaid 1) |

**Failures found and fixed:**
- `fontkit` has no default export under tsx: imported as a namespace.
- Noto Sans Devanagari has no Latin letters: text is split into script runs and each run uses Noto Sans or Noto Sans Devanagari.
- Lint rejected the script-run regular expression (combined characters in a class, unsafe regex): replaced with a per-character loop.
- The full integration run failed in `policies`: the payments test left a Completed booking that the policies test's fake clock later auto-confirmed. The payments test now closes it.
- Two first-draft e2e assertions were wrong (the bill collapses once closed; the staff menu is hidden at 390 px): the spec checks the toast and resizes after navigating.

**Not run in this phase:**
- a real Razorpay test-mode payment (no test keys in `.env` yet) and a real webhook (needs a public URL);
- the online branch of `payments.spec.ts` (it runs only when test keys are set; Checkout is stubbed and dismissed there);
- AI unit tests (no AI code changed);
- the full stack browser suite (only the specs above).

## Phase H: staff roles, people, physical verification, catalogue, analytics and audit, 19 December 2026 (feat/phase-h-staff)

Commands run from the repository root in Git Bash on the 8 GB laptop.

| Check | Command | Result |
|---|---|---|
| Types | `NODE_OPTIONS=--max-old-space-size=1536 npm run typecheck` | pass |
| Lint | `npm run lint` | pass, 0 warnings |
| Unit (JS) | `npm test` | 9/9 root + 19/19 API |
| Integration (disposable PostGIS 16, all fifteen in one database) | `node node_modules/tsx/dist/cli.mjs --test --test-concurrency=1 services/api/test/*.integration.ts` | 15/15. **permissions**: every staff route the routers serve has a row (the test reads the Express route tables); 50 routes × 6 roles = 300 checks: a role without the permission gets 403 (the shared receipt route answers 404 so it never reveals a booking), a role with it never gets 403 or 500; `/staff/permissions` returns the same matrix; the verifier, finance and support permission lists match §7.11. **staff-ops**: search by name and booking reference, masked e-mail and phone, synthetic flag; verifiers read professionals but not customers and cannot suspend; a reason is required; suspending a professional ends 1 session, withdraws 1 offer and re-offers 1 accepted job, both bookings get "Professional no longer available" and the customer a `pro_unavailable` notice; suspending twice `account_state`; the right password gives 403 `account_suspended`, a wrong one does not; reactivation lets the person sign in; history lists both decisions with effects; suspending a customer cancels the not-started booking, leaves work in progress, and the professional gets `support_cancelled`; an electrical skill cannot be approved without a visit (409 `physical_check_required`), visits outside the window are refused, a second open visit `visit_open`, notes under 5 characters refused, a failed visit does not unlock approval, a passed visit does, recording twice `visit_state`; a plumbing-only case needs no visit; physical-check flag, locality outside Pune refused, duplicate locality refused, retired locality and skill leave the public catalogue; analytics counts match the database, finance gets money but not AI, verification or fraud; audit log has every decision above, area, person, text and date filters work, sign-ins only on request; rollback keeps rows and removes the guard, re-apply restores it and keeps the flags. **identity**: updated for the new `/staff/permissions` answer. |
| Browser (stack) | `npx playwright test -c playwright.stack.config.ts tests/e2e/staff-console.spec.ts` | 1/1. Super-admin menu has all 12 pages; customer search with Synthetic tag and masked e-mail; suspend with reason and confirmation (toast "1 sessions ended"), the customer's session returns 401, reactivate; audit log filtered by area and text shows both; analytics with the synthetic notice and a 31-row table; Catalogue physical check (Electrical required), skills, localities and the locality edit dialog; a case's Physical verification panel; axe clean on each page and dialog at 1366 px; at 390 px the menu is visible, nothing scrolls sideways; screenshots. |
| Regression (stack) | same, with `fraud`, `payments`, `policies`, `booking-flow`, `catalogue` | 11/11 in one run (`video-review` see below) |
| Builds | `npm run build --workspace @skillsetu/api`, web `next build`, admin `vite build` | pass |
| Dev database | `scripts/run-api-host.ps1 -Migrate` | 022 applied; 307 bookings and 122 accounts kept; electrical marked for physical checks; the audit view returned 332 rows |

**Failures found and fixed:**
- The receipts code from Phase G had an inferred-type cycle that the API-only typecheck reported (`receipts.ts` line 52); annotated.
- The permission test first expected 403 on the shared receipt route; it answers 404 by design (no booking existence leak). The test now says so.
- The Phase 1 identity test expected the old two-field permission answer; updated.
- Lint flagged the skill-code pattern (nested repetition); rewritten like the service code check.
- axe `label-content-name-mismatch` on the physical-check buttons: the visible text is now part of the accessible name.
- Reading the 390 px screenshot showed that the scenario accounts on `synthetic.skillsetu.invalid` were not counted as synthetic (the notice said 152 of 245); every `.invalid` domain now counts (244 of 245). The duplicate-video rule had no label.

**Not run or not passing in this phase:**
- `video-review.spec.ts` could not sign in during the regression runs: repeated staff sign-ins by the specs reached the login limit (12 per account in 15 minutes), as designed. It is re-run after the window; see the session log.
- AI unit tests (no AI code changed); the full stack browser suite (only the specs above).

## Phase I: tests, security, performance, PWA and resilience, 19 December 2026 (feat/phase-i-hardening)

Commands run from the repository root in Git Bash on the 8 GB laptop.

| Check | Command | Result |
|---|---|---|
| Types | `NODE_OPTIONS=--max-old-space-size=1536 npm run typecheck` | pass |
| Lint | `npm run lint` | pass, 0 warnings |
| Unit (JS) | `npm test` | 11/11 root (new `booking-events.test.ts`) + 19/19 API |
| Unit (AI) | `cd services/ai && .venv/Scripts/python.exe -m unittest discover -s tests` | 58/58 on Pillow 13 |
| Integration (disposable PostGIS 16, all seventeen) | `node node_modules/tsx/dist/cli.mjs --test --test-concurrency=1 services/api/test/*.integration.ts` | 17/17. New: **member-isolation** 259 checks; **ai-outage** (refused and hanging AI: interpretation falls back within a 600 ms budget, matching and help work, screening fails fast); staff-ops checks the 023 rollback. |
| Browser, full stack suite | `npx playwright test -c playwright.stack.config.ts --retries=0` | 49 passed, 2 skipped (worker-lifecycle needs the scanner, ai-outage needs the AI stopped; both run separately below), 2 failed: `otp.spec.ts`, refused by the sign-up limit (8 per IP in 15 minutes) after the day's upload and lifecycle runs. Re-run after the window: 2/2 (`... tests/e2e/otp.spec.ts`). So every spec passed in this phase. |
| Sweep | `npx playwright test -c playwright.stack.config.ts tests/e2e/sweep.spec.ts` | 3/3: 116 public pages (sitemap, three languages, one of each area template), 14 signed-in, 12 staff; headers, no CSP violation, 390 px, axe clean, screenshots |
| Worker lifecycle (scanner and storage running) | `... tests/e2e/worker-lifecycle.spec.ts` | 1/1 in 28.8 s |
| AI outage on screen (AI stopped) | `... tests/e2e/ai-outage.spec.ts` | 1/1 |
| PWA | `... tests/e2e/pwa.spec.ts` | 1/1: manifest, service worker, `Page.getInstallabilityErrors` empty, offline page on public and signed-in pages, Try again |
| Public suite | `npx playwright test -c playwright.public.config.ts` | 5/5 after fixing a stale sitemap count (69 → derived from content: 108 + 702) |
| Performance | perf API on :4110 with raised limits (limiter still runs), then `node scripts/perf.mjs` | Before 023: p97.5 919, 1,205 and 1,599 ms (fail). After: match anonymous p50 50 / p90 63 / p97.5 75 ms; match signed in 61 / 75 / 87 ms; bookings list 81 / 99 / 112 ms; 189, 158 and 121 requests a second; no errors (10 connections, 20 s each). autocannon reports p90 and p97.5, not p95; the stricter p97.5 is used. |
| Throttle micro-benchmark | 50 sequential and 100 concurrent counter updates on one key | before: 37.2 ms each, 2,687 ms for 100 concurrent; after: 3.9 ms, 51 ms |
| Upload path (storage, scanner, AI running) | `node node_modules/tsx/dist/cli.mjs scripts/upload-check.ts` | pass in 33 s: EICAR infected; image clean; mislabelled file `file_signature`; storage 403; decrypt equals original; findings `doc-v1` and `video-v2`, advisory |
| Dependencies | `npm audit --audit-level=high`; `pip-audit -r requirements-lock.txt --no-deps --disable-pip` | 0 vulnerabilities; Pillow 12.0.0: 79 advisories, fixed by 13.0.0, then none |
| AI-01 recheck on Pillow 13 | `python -m app.evaluate_documents --set tune` | precision 0.944, recall 0.850, F1 0.895, accuracy 0.94 (unchanged); blind set not opened |
| Secrets | gitleaks v8.24.2 over git history | 166 commits, no leaks |
| Builds | API, web `next build`, admin `vite build` | pass |

**Failures found and fixed:**
- The perf target failed by a wide margin; the cause was found with a micro-benchmark (the counter update's commit flush) and fixed with migration 023, not by raising limits.
- The staff sweep found the Overview and Audit log, then Catalogue, wider than 390 px; the sweep now names the overflowing elements; button rows wrap and audit entries became cards.
- The public spec's sitemap count had been stale since the area pages were added.
- The video-review spec failed until the evidence storage was running; in back-to-back runs the staff specs hit the sign-in limit and code-replay protection; a shared staff session fixed the harness.
- The upload check first assumed wrong status codes (registration answers 202, submission 201).

## Phase K: final documentation, 20 December 2026 (feat/phase-j-deploy)

| Check | Command | Result |
|---|---|---|
| Types, lint | `npm run typecheck`, `npm run lint` | pass |
| Unit (JS) | `npm test` | 11/11 root + 20/20 API (new `api-doc.test.ts`: all 122 served routes plus the development mailbox are listed in docs/API_DOCUMENTATION.md) |
| Integration | `bash scripts/integration.sh` | First run 17/18: the `staff-ops` suite's process died with "JavaScript heap out of memory" at a 36 MB heap, because the laptop was out of memory (about 400 MB free). It passes alone, and the second full run passed 18/18. The permission matrix now has 312 checks (evidence routes added) and member isolation 263 (the `/policy` row added). |
| Database documentation | `bash scripts/docs/make-db-doc.sh` | generated from 23 migrations on a disposable database: 65 tables and views, 512 columns, 107 foreign keys |
| Diagrams | mermaid-cli 11, using the Playwright Chromium, on each of the 15 diagrams | all 15 render without errors; two inspected as images |
| Worked examples | `computeTrust` and `rank` run directly | newcomer 71, proven 94, troubled 63; ranking 90, 81, 68 with two exclusions (recorded in the algorithm documents) |

**Fixed:**
- The onboarding evidence routes took staff roles from a hard-coded list; they now use the permission matrix.
- Corrected in drafts before committing: the password-hash name (Argon2id, not scrypt), the AI worker interval (15 s), the hazard numbers in the AI-03 card (112 only for fire and smoke; gas uses 1906), and two test references in the SRS.

## Header fix, 20 December 2026 (feat/phase-j-deploy)

Reported by the team from a screenshot: when signed in, the area chip ("Sadashiv Peth, Pune") slid under "Find a professional". The signed-in header needs about 1,290 px but is 1,240 px wide, and the chip could not shrink.

| Check | Command | Result |
|---|---|---|
| Before the fix | a Playwright measurement script (scratch, same logic as the new spec) at 11 widths × 3 languages | 18 of 33 combinations overlapped, by 7–289 px, including 1,366–1,920 px in English |
| After the fix | `npx playwright test -c playwright.stack.config.ts tests/e2e/header-fit.spec.ts --reporter=line --retries=0` | 1 passed (7 widths × 3 languages, no overlap, no sideways scroll, one area chip visible) |
| Lint | `npm run lint` | pass |

**Fix:** the logo, menu and account no longer shrink; only the area chip gives way (its name ends in "…"). Menu spacing is compact on desktop, the tagline wraps under the logo, menu icons hide below 1,180 px, the area chip moves to its own row below 1,100 px (as on phones), and the first name hides below 960 px. The rules apply only to the website header (`site-topbar`), not the staff console.

## External demo journey, 20 December 2026 (feat/phase-j-deploy)

New spec `tests/e2e/demo-journey.spec.ts` (docs/DEMO_SCRIPT.md §3b). It plays the full customer journey in two browsers: sign-up with the email and phone codes, AI trade suggestion, booking Rahul Patil, accept, simulated travel on the live OpenStreetMap map, start code, an extra part approved by the customer, demo UPI payment, the receipt PDF and a 5-star review.

| Run | Command | Result |
|---|---|---|
| First | `npx playwright test -c playwright.stack.config.ts tests/e2e/demo-journey.spec.ts --reporter=line --retries=0` | failed at the last step: the spec looked for "Rate this visit", but the customer's button is "Leave review" (a spec error, not an app fault) |
| Second | same | 1 passed (15.0 s) |
| Recording | same, with `DEMO_RECORD=demo-recording DEMO_PACE_MS=1500` | 1 passed (59.9 s): two videos, 17 screenshots and the receipt PDF, all inspected |

Seen while recording, not yet changed:
- During travel, the trip card's estimate (from the distance between areas) and the live map's estimate (from the marker) can differ by a couple of minutes.
- After 5 pm the first free window is the next morning, so the demo shows a professional on the way to a booking for tomorrow. Run the external demo in the daytime.

## Delivery-style tracking, 20 December 2026 (feat/phase-j-deploy)

The customer's tracking panel was redesigned at the team's request: an arrival banner, a scooter marker that glides along a road route to a pin on the customer's area, the route ahead and the part travelled, a recentre button, the professional and the stages, and a single arrival estimate. The demo ride follows an OSRM road route between the two public area centres.

| Check | Command | Result |
|---|---|---|
| Types | `npm run typecheck` | pass |
| Lint | `npx eslint` on the changed files | pass (6 object-injection warnings in the new route code fixed with `.at()`) |
| Integration | `INT_PORT=56433 INT_TESTS=tracking.integration.ts bash scripts/integration.sh` | 1 passed. New checks against a stand-in router: the ride follows the road, the distance is measured along it, only the two area centres are sent, one request per ride, and a real device point is never routed. Port 55433 was inside a range Windows had reserved, so the script now takes `INT_PORT`. |
| Browser: tracking | `npx playwright test -c playwright.stack.config.ts tests/e2e/tracking.spec.ts` | first run failed and found a real bug: switching from phone sharing to the demo ride left the marker in the "real GPS" colour; fixed. Then 1 passed (14.5 s). |
| Browser: booking care | same, `tests/e2e/booking-care.spec.ts` | the 390 px Hindi and Marathi test passed. The other test passed every new tracking check, then failed twice at its last step, a full-page screenshot, with "Unable to capture screenshot" while the laptop had about 0.5 GB of memory left to hand out. Not yet passed. |
| Demo recording | `tests/e2e/demo-journey.spec.ts` with `DEMO_RECORD`, `DEMO_RECORD_PRO=off`, `DEMO_PACE_MS=1500` and a capped test runner | 1 passed (1.2 min); 18 screenshots inspected. Three earlier attempts failed on memory: a screenshot error, a browser crash and the runner's own heap. |

Runs on this laptop need the test runner capped (`NODE_OPTIONS=--max-semi-space-size=2 --max-old-space-size=384`) while VS Code, Docker, MySQL and other programs are open.

## Receipt dates and the "as soon as possible" demo, 20 December 2026 (feat/phase-j-deploy)

Reported by the team: a demo receipt showed the visit on 21 Dec but payment on 20 Dec. Two causes:
- The demo had booked the next free window, the next morning, and the professional then did the job at once.
- The receipt labelled the booked slot "Visit" and the closing time "Completed".

**Fixes:**
- **Receipts:** the receipt now shows "Booked for" (for an urgent booking, "As soon as possible (requested …)"), "Work completed" (when the professional marked it done) and "Paid on". Receipts issued earlier keep their stored snapshot and fall back to the old fields.
- **Demo:** Rahul is online for urgent jobs, and the customer books "As soon as possible", as in a delivery app.

| Check | Command | Result |
|---|---|---|
| Types, lint | `npx tsc --noEmit -p services/api`, `npx eslint` on the changed files | pass |
| Payments and receipts | `INT_PORT=56433 INT_TESTS=payments.integration.ts bash scripts/integration.sh` | 1 passed (new: the receipt carries the booking mode and the real completion time) |
| Demo journey | `tests/e2e/demo-journey.spec.ts` with `DEMO_RECORD`, `DEMO_RECORD_PRO=off`, `DEMO_PACE_MS=1500` | 1 passed (1.2 min). New checks: the booking is "now", and the request, completion and payment fall on the same day in that order. The PDF read with PyMuPDF: "Booked for: As soon as possible (requested 20 Dec 2026, 10:09 pm) · Work completed: 20 Dec 2026, 10:09 pm · Paid on: 20 Dec 2026, 10:10 pm". |

A first attempt printed the rounded urgent slot ("10:15 pm"), which is later than the 10:07 pm completion. The receipt now prints the request time instead.

## Project-wide check and corrections, 23 December 2026 (feat/phase-j-deploy)

The user asked for every mistake to be found and corrected. All suites were run on the current code, on the Windows laptop, one heavy job at a time.

| Check | Command | Result |
|---|---|---|
| Lint | `npm run lint` | pass, 0 warnings |
| Type check, all workspaces and tests | `npm run typecheck` | pass |
| Unit tests | `npm test` | 31/31 (11 + 20) |
| Integration, all 18 suites on a disposable PostGIS 16 | `INT_PORT=56433 bash scripts/integration.sh` | 18/18 in 118 s, including the new receipt assertion |
| Website build | `next build` | pass |
| Browser, all 26 files against the running stack (API with `-LocalMailbox`) | `NODE_OPTIONS="--max-semi-space-size=2 --max-old-space-size=512" sh scripts/run-e2e-stack.sh` | 53 passed, 0 failed, 2 skipped (ai-outage needs the AI stopped; worker-lifecycle needs the scanner). booking-care's first test, which failed at its screenshot for lack of memory on 20 December, passed. sweep (every page: headers, CSP, axe, 390 px) passed in 3.6 min. |

**Mistakes found and corrected:**
- Sign-up claimed "Account created. Enter the code sent to your email" even when nothing was created, because that email or phone number was already registered (the API stays silent on purpose, so the page cannot reveal who has an account). In real-email mode the development box also said the code "was sent to your real inbox" in that case. Found when the user signed up with a phone number already on their own account and no email came. Now the page says "Check your email for a 6-digit code", and a hint under the code box (English, Hindi, Marathi) explains that nothing is sent for an email or mobile number that already belongs to an account. Privacy behaviour unchanged.
- Receipts printed the trade slug ("electrician"). New receipts carry `tradeName` from `identity_v3.service_categories` ("Electrical"); receipts already issued keep their frozen snapshot. `payments.integration.ts` asserts it.
- With `OTP_PROVIDER=smtp` in `.env`, the browser tests could not run: they sign up `@skillsetu.local` addresses and read codes from the screen. `scripts/run-api-host.ps1 -LocalMailbox` now forces on-screen codes without editing `.env`.
- The setup guide said the browser suite takes about 10 minutes; it takes about 40 (26 files, one-minute pauses).

**Checked and left as designed:** a professional can start a scheduled job before its slot, but only with the start code the customer reads out in person, so both have agreed. The receipt labels that made this look wrong were fixed on 20 December.

**Gmail:** the user's app password was accepted by smtp.gmail.com (a sign-in check that sends nothing). No code has yet been confirmed arriving in an inbox; the first attempt created no account because its phone number was already registered.
