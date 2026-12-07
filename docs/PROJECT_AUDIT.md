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

## December 7 Windows review

The v2 checkout at `19b549f` contains 79 tracked files. The read pass covered all 79, including the logo, lockfiles, documentation and archived logs. Local secrets, installed dependencies, build caches and the legacy database dump are outside the source inventory. The only published brand asset in v2 is the bridge logo. Its SHA-256 is `26962d4834dcf2395066a640696ffe0f203edb3b50fca11cd0096610eff6bb75`.

The three MVP archive names in the 121-row inventory identify different revisions. The original ZIP was unavailable in the searched Desktop, Documents and Downloads locations. A read-only comparison of the current legacy source with the 64-entry foundation manifest matched 63 hashes. Only `services/backend/package-lock.json` differed. Seven of the 22 original MVP entries match the current checkout byte for byte. These differences affect which statements a reviewer can reproduce.

| Claim from the brief | Evidence and limits on December 7 | Decision for v2 |
| --- | --- | --- |
| Registration, login, categories, seeded workers, matching, estimate and bookings | The local legacy API defines these routes. Source includes bcrypt hash/compare, JWT signing, score contributions, distance and sorting. Seed and migration files exist. No legacy database or live account was used to exercise the journeys. | Keep the ideas of local fallback and explained ranking. Design new authentication, queries, schema and customer flow. |
| Missing staff and worker actions | Local `App.jsx` imports and renders `WorkerPortal`. The legacy API implements worker jobs, status updates, staff professional review and booking reviews. A staff-route test reads source text. | Build an independent staff origin and verify every authorized action with server tests and a browser journey. |
| Status and billing conflict | Legacy lifecycle tests accept worker rejection as cancellation and customer confirmation after worker completion. The requested domain distinguishes decline, travel stages, completion and disputes. | Implement the proposed state machines, transactional history and immutable platform bill in phases 8–10. |
| Shipped secret and prefilled password | The local legacy backend has a nonempty JWT secret assignment. The login form initializes its password with a nonempty literal. The three recorded ZIP inventories list no actual `.env`. The local file alone cannot establish distribution or public exposure. | Exclude credentials and legacy account data. Rotate the legacy signing credential with its owner if it was distributed or reused. |
| CI and test coverage | Both desktop starter ZIPs contain PR triggers, change detection and an always-running `ci-gate`. Branch protection is a remote setting. Current v2 Git has no remote. | Preserve the single required check and verify it on a real PR, including a failing run that blocks merge. |
| Classifier quality | Fresh read-only tests passed for four fallback cases, two booking lifecycle cases, two OTP cases and one web source assertion. Two Python tests passed, including 50/50 legacy examples. Four v2 contract tests passed separately. | Build a frozen multilingual evaluation set for v2. Customer, worker and staff browser journeys still require staging evidence. |

Keep only the verified logo and subsequently approved UI photos as assets. Treat the older starter's logo variants as candidates until the team identifies their intended use. All business code, database objects, pages, copy, evaluation data and provider integrations follow the v2 design. The legacy database remains outside the migration path.

### Phase 1 items to reconcile before public-site work

1. Verify the GitHub PR gate and branch protection on the intended repository. Record the remote evidence separately from the local foundation results.
2. Complete the shared component states for loading, empty, error and offline screens, alongside keyboard and reduced-motion examples. The foundation currently has CSS tokens and two static previews.
3. Map the brief to acceptance evidence as each vertical slice lands. OpenAPI currently describes health. Real database constraints, session permissions, signed-evidence access, webhook idempotency, scoped location and restoration need integration tests in their assigned phases. Record the exact check, fixture, result and owning phase.
4. Assign SAST to CI before adding business endpoints. The existing workflow covers lint, types, unit tests, builds, dependency and secret checks, Compose probes and five image scans. Provisioning, deployment and restore rehearsal belong to the staging phase.

### Repeat the checks in Windows PowerShell

Run from the v2 repository. The legacy tests below exercise local functions and read source files. Python bytecode writes are disabled for the legacy checkout.

```powershell
Set-Location 'C:\Users\Admin\Desktop\skillsetu_v2'
node --experimental-strip-types --test tests/contracts.test.mjs
if ($LASTEXITCODE) { throw 'v2 contract tests failed' }
$legacy = 'C:\Users\Admin\Desktop\skillsetu_project'
$env:AI_SERVICE_URL = ''
node --test "$legacy/services/backend/test/*.test.js" "$legacy/apps/web/test/*.test.js"
if ($LASTEXITCODE) { throw 'Legacy Node tests failed' }
$python = (Resolve-Path 'services/ai/.venv/Scripts/python.exe').Path
Push-Location "$legacy/services/ai"
try {
    & $python -B -m unittest discover -s tests -v
    if ($LASTEXITCODE) { throw 'Legacy AI tests failed' }
} finally { Pop-Location }
```

Expected on the audited revisions: four v2 tests, nine legacy Node tests and two legacy Python tests passed. The Python suite prints 50/50. The audit changes documentation only. The existing web preview displays the bridge logo and a Phase 1 label.

To independently check a recovered original ZIP, place it in Downloads under the inventoried name and run this from the repository. It reads each file entry in memory and checks its name and content hash against the recorded inventory.

```powershell
$original = Join-Path $env:USERPROFILE 'Downloads/skillsetu_mvp_30_40.zip'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$expected = @(Import-Csv docs/ARCHIVE_INVENTORY.csv | Where-Object archive -eq 'skillsetu_mvp_30_40.zip')
$zip = [IO.Compression.ZipFile]::OpenRead($original)
try {
    $entries = @($zip.Entries | Where-Object Name)
    if ($entries.Count -ne $expected.Count) { throw 'File count differs' }
    foreach ($row in $expected) {
        $entry = $zip.GetEntry($row.path)
        if (!$entry) { throw "Missing entry $($row.path)" }
        $stream = $entry.Open()
        try { $digest = (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash }
        finally { $stream.Dispose() }
        if ($digest -ne $row.sha256) { throw "Hash differs for $($row.path)" }
    }
    "Matched $($entries.Count) original entries"
} finally { $zip.Dispose() }
```

Expected for the exact original archive: 22 matching entries. This ZIP check awaits the original file.

## Official presentation reconciliation

The 15 slides and 15 speaker-note parts establish the three roles, five mandatory research modules and five-month direction. The current API and AI implementations expose liveness endpoints. There are no executable business migrations, evidence-analysis jobs, pretrained model artifacts, labelled v2 benchmark or persisted trust snapshots in this revision. The shared advisory type and booking vocabularies provide interfaces only. The npm lock and separate Python locks reproduce the foundation. See VISION_TRACEABILITY.md for requirement-specific gaps and IMPLEMENTATION_PLAN.md for their assigned phases.
