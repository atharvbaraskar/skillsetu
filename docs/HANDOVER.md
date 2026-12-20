# SkillSetu handover

Written 9 December 2026, at commit e142dbc on `feat/ui-polish-and-otp`, for the developer taking over the project. It covers what SkillSetu is, how it is built, where the code lives, what works, what is missing and the problems we hit. Set up the laptop first with [SETUP_GUIDE.md](SETUP_GUIDE.md); this guide assumes the site runs.

## 1. What SkillSetu is

SkillSetu is a pilot home-services marketplace for Pune. A customer describes a problem in English, Hindi, Marathi or Hinglish. An AI service suggests the trade (electrician, plumber, carpenter, painter, AC, appliance, vehicle, mason). The site lists only professionals whose specific skills a human reviewer approved, and ranks them with visible reasons. The customer books, the professional does the job, and the customer pays (simulated) and reviews.

Main principle: **AI advises, people decide.** Staff make every verification decision, and evidence stays private.

Sources of scope, in order: [MASTER_REQUIREMENTS.md](MASTER_REQUIREMENTS.md), the official project presentation (summarized in [VISION_TRACEABILITY.md](VISION_TRACEABILITY.md)), then [PHASE_PLAN.md](PHASE_PLAN.md).

## 2. Where things stand (20 December 2026)

- **Branches:**
  - Each phase has a feature branch (`feat/phase-…`) and reviewable PR branches (`pr/phase-…`), stacked in order: Q, B, C, D, E, F, G, H, I, J, K.
  - The PR texts are in `docs/pull-requests/`. Merge them in that order, after Om's `feat/ui-polish-and-otp` (PR #36).
  - `main` stops at Phase 4.
- **Built and tested:** every phase from 0 to I, with Phase J (deployment) prepared. In short:
  - the multilingual public site;
  - accounts;
  - professional onboarding with encrypted, virus-scanned evidence and physical checks;
  - booking with dispatch, slot holds, policies, live tracking, chat, payments (Razorpay test mode), receipts and payouts;
  - the five AI modules;
  - a staff console with an enforced permission matrix, people management, analytics and an audit log;
  - a PWA, security hardening and performance work.

  The feature-by-feature status is in [VISION_TRACEABILITY.md](VISION_TRACEABILITY.md), and requirement by requirement in [SRS.md](SRS.md).
- **Not done or not proven:** [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md). Main items:
  - AI evaluated on synthetic sets only;
  - payments in test mode with the live test-key run pending;
  - no SMS;
  - not yet deployed.
- **Measured results:** [TEST_REPORT.md](TEST_REPORT.md), [AI_EVALUATION_REPORT.md](AI_EVALUATION_REPORT.md), [PROJECT_STATE.md](PROJECT_STATE.md).
- **Last checked state:**
  - lint, typecheck and unit tests (11 + 20) pass;
  - 18 of 18 integration suites;
  - the full-stack browser suite: 49 passed in one run, plus the sign-up and lifecycle specs run separately;
  - public suite 5 of 5;
  - AI unit tests 58 of 58.

## 3. Architecture

```
Browser ──► Website (Next.js 16, :3000)  ┐
        └─► Staff console (Vite+React, :5174) ┴─► API (Express 5 + zod, :4100, /api/v1/auth/*)
                                                     ├─► PostgreSQL 16 + PostGIS (Docker, :5433)
                                                     ├─► AI service (FastAPI, Docker, :8100) ─► optional Ollama
                                                     └─► Evidence store (MinIO + ClamAV; only for onboarding uploads)
```

On the public server, Caddy (HTTPS) is the only entry point and serves the API under `/api` on both the site and staff addresses (docs/DEPLOYMENT_GUIDE.md, docs/DIAGRAMS.md).

On an 8 GB laptop only the database and AI service run in Docker. The API, website and staff console run on Windows (`scripts/start-dev.ps1`). The full Docker stack (`compose.yaml`) also works on machines with more memory.

**Security rules.** Keep them. The API depends on all of them.

- **Allowed origins.** Locally the API answers only `http://127.0.0.1:3000` (website) and `http://127.0.0.1:5174` (staff); use 127.0.0.1, not localhost. On the server it answers the two HTTPS addresses.
- **Session cookie.** It is HTTP-only and `SameSite=Strict`. Staff sessions last 1 hour and others 8 hours. Staff routes reject non-staff sessions, and the reverse also holds.
- **Request marker.** Every non-GET request needs the header `X-SkillSetu-Request: 1` and a JSON body.
- **Methods.** CORS allows only GET, POST and PATCH. Deletes are `POST …/remove`.
- **Rate limits.**
  - signed in: 120 requests a minute per account and IP, with a 1,200 per-IP ceiling; signed out: 120 a minute per IP
  - routes outside `/api/v1/auth`: 300 a minute per IP
  - 8 registrations per IP per 15 minutes
  - 32 logins per IP and 12 per email per 15 minutes
  - code sends and checks limited per email

  Behind the reverse proxy the visitor's address comes from X-Forwarded-For (`TRUST_PROXY`). Don't loosen these limits to make tests pass.
- **Staff roles.** Every staff route takes its roles from `services/api/src/permissions.ts`. Add a new staff route there and to `permissions.integration.ts`, or the test fails.
- **No account enumeration.** Register and "send code" always answer with success, even for an existing email or phone.
- **Secrets.** They live in `.env`, never in Git or logs. The API logs only a keyed digest of problem text.

## 4. Code map

| Path | What it is |
|---|---|
| `apps/web/app/` | Website. `[locale]/…` holds the routes (en, hi, mr). The `*-page.tsx` files are the screens. `session.tsx` holds the session, language and area. `site-header.tsx`, `notifications.tsx` and `location.tsx` are the header parts. |
| `apps/web/content/` | Reviewed multilingual content: `trades.json`, `pages.json` and helpers in `catalog.ts` |
| `apps/admin/src/` | Staff console: `App.tsx` has the tabs, `Verification.tsx` the review queue |
| `packages/ui/src/` | Shared design system: `skillsetu.css` (teal and cream, Manrope and DM Sans), `kit.tsx`, `icons.tsx`, and `api.ts` (API client and error messages) |
| `services/api/src/` | API. `identity.ts` handles accounts, codes, sessions and staff TOTP. `onboarding.ts` covers applications and evidence. `verification.ts` holds staff decisions. `marketplace.ts` holds everything customer- and booking-related. `matching.ts` ranks, `brain.ts` is the AI client, `migrate.ts` migrates, and `seed.ts` loads demo data. |
| `services/ai/app/` | AI service: `problem.py` (lexicon classifier), `llm.py` (optional Ollama), `evaluate.py` (metrics). Data sets are in `services/ai/data/`. |
| `infra/migrations/` | SQL migrations 001–023, each with a down script that keeps data |
| `deploy/` | Production Compose override, Caddyfile, ARM PostGIS image, backups, server init script |
| `infra/openapi.yaml` | Phase 4 API contract, no longer maintained; docs/API_DOCUMENTATION.md is current and test-checked |
| `tests/` | `e2e/` full-stack browser tests, `public/` public pages and axe, `marketplace/flow.mjs` 14-step API flow, `contracts.test.mjs` |
| `scripts/` | `setup-dev.ps1`, `start-dev.ps1`, `run-api-host.ps1` (-Migrate, -Seed), `demo-staff-code.ps1`, `run-e2e-stack.sh` |
| `.github/workflows/ci.yml` | CI: node (lint, types, unit, all 18 integration suites, builds, audits), ai, secrets (gitleaks), dependency review, deploy-check, containers, then `ci-gate`. Runs on pull requests and on pushes to `main`. |

**Database schemas:** `identity_v3` (accounts, sessions, codes, limits, audit, account actions), `onboarding` (applications, evidence, claims, skills, screening jobs), `verification` (decisions, findings, signatures, video reviews, site visits) and `marketplace` (everything else). Every table, column, constraint and grant is in [DATABASE_DOCUMENTATION.md](DATABASE_DOCUMENTATION.md), generated from the migrations by `bash scripts/docs/make-db-doc.sh`.

## 5. How to add a feature (the pattern used so far)

1. **API.** Add the route in the module for its area (one file per area under `services/api/src/`, mounted in `identity.ts`).
   - Validate input with `z.strictObject` (unknown fields are rejected).
   - Get the user with `actor(req)` and check the role. For staff, use a permission from `permissions.ts`; never a role list.
   - Use `transaction(...)` with row locks for state changes.
   - Return errors as `HttpError(status, 'code')`, and add a friendly message for the code in `packages/ui/src/api.ts`.
   - List the route in `docs/API_DOCUMENTATION.md`, or `api-doc.test.ts` fails. Add a row to `member-isolation.integration.ts` or `permissions.integration.ts`, or those fail too.
2. **Database.** Add `infra/migrations/00N_name.up.sql` and `.down.sql`.
   - Since 005, new migrations are idempotent (`IF NOT EXISTS`) and listed in the `extensions` array in `migrate.ts`. They re-run on every `-Migrate`.
   - Down scripts revoke access and keep rows. Never write a down script that drops user data.
3. **Web.** Add the screen in `apps/web/app/`.
   - Every visible string uses `t('English', 'हिंदी', 'मराठी')`, and trade names come from `content/trades.json`.
   - Reuse classes in `packages/ui/src/skillsetu.css` and keep the existing design.
   - Every screen needs loading, empty and error states.
4. **Tests.** Add an integration test (`services/api/test/*.integration.ts`, run with `bash scripts/integration.sh`) and a spec in `tests/e2e/`. Reuse `helpers.ts`, which provides `customer()`, `demoLogin()`, `bookScheduled()` and `apiCall()` with retry on HTTP 429.
   - Check 390 px width and Hindi/Marathi overflow.
   - Signed-in axe checks are in `a11y-signed-in.spec.ts`.
5. **Records.** Update the row in `VISION_TRACEABILITY.md`, plus `TEST_REPORT.md` (real results, including failures) and `PROJECT_STATE.md`. See AGENTS.md.

## 6. Problems we hit (read before debugging)

- **Database freezes in Docker.** Under memory pressure on Windows, Postgres inside Docker's WSL VM froze. Every API call took 10 s and returned 503. `docker kill` hung. The fix: quit Docker Desktop, run `wsl --shutdown`, then restart. Postgres recovered with no data loss.
- **Builds run out of memory.** On 8 GB, `npm ci` inside the api/web/admin Docker image builds runs out of memory. That is why the apps run on the host. `next build` needs about 900 MB free.
- **Signed out on a refresh.** Use `127.0.0.1`. Since d44b4bd, a 429 or 5xx on `/me` no longer signs people out on screen.
- **No verification code arrives.** That email or phone already has an account (phone numbers are unique). In development, codes appear in the yellow mailbox box, never by SMS.
- **Browser tests fail with 429.** Run `scripts/run-e2e-stack.sh`, which pauses 61 s between files.
- **Flaky search test.** React briefly renders a hidden copy of the page from `loading.tsx` during streaming. Find elements by role (`getByRole`), not `getByLabel`.
- **Test data.** Browser tests add accounts on `@skillsetu.local` and cancelled bookings to the local database. Demo professionals Suresh Pawar and Amit Kulkarni get closed test jobs.
- **The AI is a word list.** Round-2 numbers are optimistic because the lexicon was tuned on that set. Ollama has never run against a real model.

## 7. Suggested next work, in order

1. **Merge the stacked PRs** (Q to K) after PR #36, letting CI run on each. The new `deploy-check` job builds the ARM database image.
2. **Deploy** to Oracle Always Free with docs/DEPLOYMENT_GUIDE.md. The team creates the account and machine; nothing secret goes into Git or chat.
3. **Razorpay test keys:** add them on the server, run one test payment, and point the webhook at `/api/v1/webhooks/razorpay`.
4. **Real, consented evidence:** at least 20 skill videos for AI-02, redacted documents for AI-01, and a teammate-written problem set (`problems_blind_v2`) for AI-03. Report the numbers honestly.
5. **Before any real users:** a legal review of the terms and privacy pages, an SMS provider (DLT) for phone verification, a staffed support rota and off-server backups.

## 8. Ownership and access

The repository is `github.com/atharvbaraskar/skillsetu`. CODEOWNERS lists atharvbaraskar, ombadar2005-source and yashdhuppe04. Ask the repository owner for maintainer or admin rights before you need to merge pull requests, change branch protection or manage Dependabot.

Each laptop has its own `.env` and local database. Nothing secret is in Git. Connected only when the team configures them: Gmail SMTP (an app password) for e-mail codes and Razorpay in test mode. There is no SMS provider or paid service. Hosting is Oracle Always Free, at ₹0.
