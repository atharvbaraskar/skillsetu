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
