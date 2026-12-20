# SkillSetu handover

Written 9 December 2026, at commit e142dbc on `feat/ui-polish-and-otp`, for the developer taking over the project. It covers what SkillSetu is, how it is built, where the code lives, what works, what is missing and the problems we hit. Set up the laptop first with [SETUP_GUIDE.md](SETUP_GUIDE.md); this guide assumes the site runs.

## 1. What SkillSetu is

SkillSetu is a pilot home-services marketplace for Pune. A customer describes a problem in English, Hindi, Marathi or Hinglish. An AI service suggests the trade (electrician, plumber, carpenter, painter, AC, appliance, vehicle, mason). The site lists only professionals whose specific skills a human reviewer approved, and ranks them with visible reasons. The customer books, the professional does the job, and the customer pays (simulated) and reviews.

Main principle: **AI advises, people decide.** Staff make every verification decision, and evidence stays private.

Sources of scope, in order: [MASTER_REQUIREMENTS.md](MASTER_REQUIREMENTS.md), the official project presentation (summarized in [VISION_TRACEABILITY.md](VISION_TRACEABILITY.md)), then [PHASE_PLAN.md](PHASE_PLAN.md).

## 2. Where things stand

- **Branch:** all current work is on `feat/ui-polish-and-otp`. `main` stops at Phase 4 (PR #35). This branch contains all of `main` plus the UI redesign, marketplace, staff console and this round's features.
- **Phases 0–4 are done and merged:**
  - foundation and CI
  - the public multilingual site
  - accounts with email and phone codes and staff TOTP
  - professional onboarding with private, encrypted, virus-scanned evidence
- **Built on this branch, beyond Phase 4:**

  | Area | What works |
  |---|---|
  | Staff console | Verification queue with human decisions, bookings, directory, problem reports |
  | AI-03 problem understanding | Lexicon v2, three trade choices on every answer, optional local Ollama model |
  | Matching | Explainable `match-v1`, using approved skills only |
  | Bookings | Full lifecycle: start code, extra-work approval, itemised bill, cash or simulated UPI, reviews, disputes |
  | Customer tools | Area selector, profile with saved addresses, notification bell, reschedule, report a problem / SOS |
  | Trip progress | Reported by the professional, with an estimated ETA (no GPS) |

- **Not built:**
  - AI-01 document screening, AI-02 video review, AI-04 fraud signals
  - real payments (Razorpay test mode), real SMS, GPS and live tracking
  - deployment and staging
- **Measured results:** [TEST_REPORT.md](TEST_REPORT.md), [AI_EVALUATION_REPORT.md](AI_EVALUATION_REPORT.md), [PROJECT_STATE.md](PROJECT_STATE.md).
- **Last checked state:**
  - lint, typecheck and unit tests pass
  - public suite 5/5 and full-stack browser suite 24/24 with no retries
  - AI unit tests 28/28

## 3. Architecture

```
Browser ──► Website (Next.js 16, :3000)  ┐
        └─► Staff console (Vite+React, :5174) ┴─► API (Express 5 + zod, :4100, /api/v1/auth/*)
                                                     ├─► PostgreSQL 16 + PostGIS (Docker, :5433)
                                                     ├─► AI service (FastAPI, Docker, :8100) ─► optional Ollama
                                                     └─► Evidence store (MinIO + ClamAV; only for onboarding uploads)
```

On an 8 GB laptop only the database and AI service run in Docker. The API, website and staff console run on Windows (`scripts/start-dev.ps1`). The full Docker stack (`compose.yaml`) also works on machines with more memory.

**Security rules.** Keep them. The API depends on all of them.

- **Allowed origins.** The API answers only `http://127.0.0.1:3000` (website) and `http://127.0.0.1:5174` (staff). Use 127.0.0.1, not localhost.
- **Session cookie.** It is HTTP-only and `SameSite=Strict`. Staff sessions last 1 hour and others 8 hours. Staff routes reject non-staff sessions, and the reverse also holds.
- **Request marker.** Every non-GET request needs the header `X-SkillSetu-Request: 1` and a JSON body.
- **Methods.** CORS allows only GET, POST and PATCH. Deletes are `POST …/remove`.
- **Rate limits.**
  - 120 requests per minute per IP
  - 8 registrations per IP per 15 minutes
  - 32 logins per IP and 12 per email per 15 minutes
  - code sends and checks limited per email

  Customers behind one mobile-carrier IP share these limits. Revisit before a pilot; don't loosen them to make tests pass.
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
| `infra/migrations/` | SQL migrations 001–007, each with a down script |
| `infra/openapi.yaml` | API contract |
| `tests/` | `e2e/` full-stack browser tests, `public/` public pages and axe, `marketplace/flow.mjs` 14-step API flow, `contracts.test.mjs` |
| `scripts/` | `setup-dev.ps1`, `start-dev.ps1`, `run-api-host.ps1` (-Migrate, -Seed), `demo-staff-code.ps1`, `run-e2e-stack.sh` |
| `.github/workflows/ci.yml` | CI: node, ai, secrets, containers, then `ci-gate`. Runs on pull requests and on pushes to `main`. |

**Database schemas:**

- `identity_v3`: accounts, sessions, challenges, throttle, consent_logs, auth_audit, service_categories
- `onboarding`: cases, submissions, evidence, submitted_evidence, claims, skills, analysis_jobs
- `marketplace`: pro_profiles, bookings, booking_events, bill_items, reviews, localities, problem_requests, addresses, notification_reads, complaints. Disputes are a booking status (`Disputed`) plus booking events, not a separate table.

## 5. How to add a feature (the pattern used so far)

1. **API.** Add the route in `services/api/src/marketplace.ts`.
   - Validate input with `z.strictObject` (unknown fields are rejected).
   - Get the user with `actor(req)` and check the role.
   - Use `transaction(...)` with row locks for state changes.
   - Return errors as `HttpError(status, 'code')`, and add a friendly message for the code in `packages/ui/src/api.ts`.
2. **Database.** Add `infra/migrations/00N_name.up.sql` and `.down.sql`.
   - Since 005, new migrations are idempotent (`IF NOT EXISTS`) and listed in the `extensions` array in `migrate.ts`. They re-run on every `-Migrate`.
   - Down scripts revoke access and keep rows. Never write a down script that drops user data.
3. **Web.** Add the screen in `apps/web/app/`.
   - Every visible string uses `t('English', 'हिंदी', 'मराठी')`, and trade names come from `content/trades.json`.
   - Reuse classes in `packages/ui/src/skillsetu.css` and keep the existing design.
   - Every screen needs loading, empty and error states.
4. **Tests.** Add a spec in `tests/e2e/`. Reuse `helpers.ts`, which provides `customer()`, `demoLogin()`, `bookScheduled()` and `apiCall()` with retry on HTTP 429.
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

1. **Merge to `main`.** Open a pull request from `feat/ui-polish-and-otp`, let CI run, and merge it so `main` is current again.
2. **Pilot blockers.**
   - Choose a support phone and email and add them to the contact page.
   - Decide the per-IP limit policy (CGNAT users).
   - Rebuild the API, web and admin Docker images on a machine with more memory.
3. **AI-03 evidence.** Collect an independently written set of 300+ problem sentences and freeze it, measure urgency F1, and compare against a trained classifier. Report real numbers only.
4. **Phase 9.** Real-time updates with Redis/Socket.IO in place of 20-second polling, and consented location for tracking.
5. **Phase 10.** Razorpay in test mode, versioned pricing rules, invoices and refunds.
6. **AI-01, AI-02, AI-04.** Document screening, skill-video review and fraud signals. Each needs licensed or synthetic data and must stay advisory to staff.

## 8. Ownership and access

The repository is `github.com/atharvbaraskar/skillsetu`. CODEOWNERS lists atharvbaraskar, ombadar2005-source and yashdhuppe04. Ask the repository owner for maintainer or admin rights before you need to merge pull requests, change branch protection or manage Dependabot.

Each laptop has its own `.env` and local database. Nothing secret is in Git. No external services or paid accounts are connected: there is no payment gateway, SMS, SMTP server, hosting or domain.
