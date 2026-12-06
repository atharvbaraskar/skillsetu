# Phase 0 — repository audit
Three ZIP archives audited (22 + 35 + 64 = 121 file entries, including repeated copies), all CRC readable; every file read and hashed in ARCHIVE_INVENTORY.csv. Key code paths structurally reviewed; this is not exhaustive line-by-line security review. Existing Git bundle lists main and feat/p0-foundation. No external pipeline repo or GitHub settings accessible. The separate new specification supersedes the legacy design. Original source archives and database untouched.

## Repo reality
Original MVP: apps/web (Vite React), services/backend (Express), services/ai (FastAPI), DB compose only; 6 base schema tables; 4 classifier tests. Corrected archive: email OTP endpoints, skills, professional status and history, worker portal orphaned; local logo/assets, lockfiles. Latest foundation: 64 files, adds staff route, worker/status/review endpoints, test files, compose override and CI. Ports web 5173, API 4000, AI 8000, PostgreSQL 5432; user reported home page and services running on Windows; API health screenshot showed database connected. Exact current local checkout unavailable.

Latest archive /api/v1 routes: GET health, auth/me, professionals/me, service-categories, professionals, bookings, admin/professionals, workers/jobs; POST auth/register, auth/login, auth/verify-contacts, auth/resend-contacts, professionals/register, problem-requests, bookings/estimate, bookings, bookings/:id/review; PATCH professionals/me/availability, admin/professionals/:id, workers/jobs/:id/status, bookings/:id/status. AI GET /health and POST /classify. Existing problem-requests API requires signed-in customer; new visitor browsing/analysis needs separate design. Archive migration defines users, auth_otp_challenges, auth_otp_rate_limits, service_categories, professionals, professional_verification_history, skills, professional_skills, problem_requests, bookings, booking_status_history, reviews. User's earlier backup separately listed professional_locations and no reviews at that time; do not assume current DB matches either archive exactly. Legacy config keys DATABASE_URL, JWT_SECRET, PORT, RESEND_API_KEY, OTP_FROM_EMAIL, AI_SERVICE_URL, ALLOW_DEV_SEED, ALLOW_DEMO_APPROVAL; other code-level keys include NODE_ENV, ADMIN_EMAIL, ADMIN_PASSWORD. No values disclosed. No actual .env member in inspected archives; possible prior exposure in unseen repo/history not ruled out. Gitignore in latest excludes .env and .env.* except example.

## Risk register
| Priority | Evidence | New-system response |
|---|---|---|
| Critical | Prefilled login password in App.jsx; bearer JWT stored in sessionStorage; 8h TTL | remove prefill, Argon2id/session rotation, mandatory staff TOTP, throttling, secret scan/rotate if ever exposed |
| Critical | staff is route in same app; admin approval note default empty, demo-only verification, no evidence | separate app and permissions, mandatory reason, audit + private evidence |
| Critical | booking stages mixed into statuses, reject maps to cancelled, customer confirms completion; no versioned bill | exact statuses, separate stage, DB transitions, platform bill and dispute |
| High | no production storage/scanning/location consent and expiry, no PostGIS | private encrypted storage, scope+TTL, spatial schema |
| High | rule classification only, 50 authored examples in latest, visitor analysis blocked | nine advisory modules, 300+ eval, visitor path with abuse caps |
| High | existing image hotlinks and iStock photo/link | self-host only approved/licensed photos, alt text, credits |
| High | CI only syntax/unit/build/audit jobs, no real DB integration/Playwright or container scans; no branch protection proof | always-reporting aggregate gate, test services and security checks |
| Medium | frontend 'lint' is esbuild JSX parse, web test is string search; old build blocked in archive log | actual lint/type tests/browser builds in v2 |
| High | migrations and data compatibility not verified in latest live installation; legacy data may contain personal info | new isolated DB, optional explicit ETL with restore and reconciliation |

## Assets (same raster hashes in corrected and foundation archives)
| File | Dimensions | Inspection and disposition | Licence evidence |
|---|---|---|---|
| skillsetu-logo.png | 1254x1254 | bridge logo with blue and orange; preserve exact asset | user-directed brand retention; ownership to confirm before public launch |
| f00ab4df455700aeb2ff86da0cb79fe2.png | 626x417 | technician repairing AC; retain as candidate, not publish until rights recorded | no independent licence evidence |
| hero.png | 343x361 | abstract layered graphic, not a worker photo; exclude from new design unless explicitly approved | unknown |
| istockphoto-1318896654-2048x2048.jpg | 2048x1365 | watermarked door-lock repair photo; quarantine/exclude | no confirmed iStock licence |
| react.svg, vite.svg | vector | framework marks; unnecessary in marketplace UI | not selected |
External Unsplash and iStock links in App.jsx are not approved for reuse. No external photos downloaded during Phase 0. Asset manifest must record original source, creator, licence, date acquired, local path, alt text, restrictions, approval.

## Actual test report (fresh isolated copy of foundation, Node 22.16.0, Python 3.13.5)
Backend node --test: 8 tests, pass 8, fail 0 (127.130271 ms). AI unittest: 2 tests, OK (0.019 s), labelled evaluation 50/50. Frontend node --test: 1 test, pass 1, fail 0 (78.180109 ms). No dependency installs, production build, Docker integration, API/browser, security scan or remote CI rerun in this audit. User earlier posted backend 8/8 and AI 2/2 and frontend npm ci 0 vulnerabilities; backend post-fix audit, migration and build logs not provided. Old tests are not v2 implementation evidence.
