# SkillSetu 2.0 — Pune public pilot

Separate greenfield repository. The public pilot includes localised service guides and privacy information. Accounts and bookings are scheduled for later phases. Phase 0 documents are included. The legacy project, its Docker container and database are not used.

## Requirements

- Windows PowerShell, Git, Docker Desktop with Compose v2.
- Node.js 22.13+ (22.x) or 24.x LTS, npm 10 or later. CI targets both Node majors.
- Python 3.13 with the Windows `py` launcher.
- Internet access to npm, PyPI and the container registries. No external provider credentials required.

**New team laptop?** Follow [docs/SETUP_GUIDE.md](docs/SETUP_GUIDE.md): two scripts take a fresh clone to a running website, API and staff console. **Taking over development?** Read [docs/HANDOVER.md](docs/HANDOVER.md).

## Initial setup (from repository root)

```powershell
node --version
npm --version
py -3.13 --version
docker compose version
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\init-local.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\init-python.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\check-phase1.ps1
```

The first script creates local random secrets without displaying them, generates `package-lock.json` if absent, and runs `npm ci`. The second generates missing Python runtime and development locks in an isolated temporary virtual environment. Pass `-Refresh` to `init-python.ps1` after changing the Python requirements. Keep all three validated lockfiles in Git. The Python files pin package versions using `pip freeze`. Do not use force audit fixes or approve arbitrary package scripts.

## Local stack startup

Local object storage runs the MinIO server from the Chainguard image pinned in `infra/storage/Dockerfile`. The runtime contains the server and its license on Alpine and runs as UID 65532. [Chainguard MinIO image](https://images.chainguard.dev/directory/image/minio/overview)

```powershell
foreach ($service in @('web', 'api', 'admin', 'ai', 'storage')) {
    docker compose build $service
    if ($LASTEXITCODE -ne 0) { throw "Build failed for $service" }
}
docker compose up -d --no-build --wait --wait-timeout 240
if ($LASTEXITCODE -ne 0) { throw 'Stack readiness check failed' }
docker compose ps
Invoke-RestMethod http://127.0.0.1:3000/health
Invoke-RestMethod http://127.0.0.1:4100/api/v1/health
Invoke-RestMethod http://127.0.0.1:8100/health
docker compose exec -T db psql -v ON_ERROR_STOP=1 -U skillsetu_v2 -d skillsetu_v2 -c 'SELECT PostGIS_Version();'
docker compose exec -T redis redis-cli ping
Invoke-WebRequest -UseBasicParsing http://127.0.0.1:9100/minio/health/live | Select-Object StatusCode
```

Web: http://127.0.0.1:3000 (public service guides in English, Hindi and Marathi). Admin: http://127.0.0.1:5174 (separate, empty development preview, no staff data or operations). API: port 4100; AI: port 8100; PostgreSQL: 5433; Redis: 6380; object storage: 9100; console: 9101. Health routes check process liveness only; they do not establish that the API uses the database. Database schema, auth, queues and other business logic begin in later phases. Redis and MinIO are strictly local development services. Do not expose them publicly. The admin container serves the Vite build through unprivileged Nginx. The web container runs the standalone Next.js server.

Stop only this stack without deleting volumes:

```powershell
docker compose stop
```

Never run destructive volume or database reset commands against the legacy app. If a port conflicts, stop the new startup and identify the listener; do not remove existing containers.

## Git and CI

Work on `feat/phase-1-repo-foundation`. Add only source, docs and validated lockfiles. Inspect `git status --short` and verify `.env` is ignored (`git check-ignore .env`). Open a PR against the configured remote and require `ci-gate` in GitHub repository settings. The workflow reports changed areas and runs lint, type checks, tests, builds, dependency and secret audits, Compose smoke checks, and application image scans for every PR. Phase 1 CI has no release or deployment workflow.

## Phase 1 evidence and limitations

See `docs/PROJECT_STATE.md` for the Windows verification results. The archive's original evidence is in `docs/PHASE_1_REPORT.md` and `docs/test-output/`. Phase 2 requires approval.

## Foundation feedback and browser checks

The web route uses the shared loading and error components. Keyboard users can focus **Try again** and activate it with Enter. The staff preview shows an empty workspace online, displays an offline message when connectivity is lost and returns to the preview when the connection returns. Reduced-motion users see a static loading skeleton. The test fixture lives in `tests/preview` and uses port 55175 on loopback.

```powershell
Set-Location 'C:\Users\Admin\Desktop\skillsetu_v2'
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\check-phase1.ps1
npx.cmd playwright install --only-shell chromium
npx.cmd playwright test
```

A successful browser run reports two passing tests. The first covers the staff preview losing and regaining connectivity. The second checks the skeleton, keyboard focus and retry callback at a mobile viewport. Run the source script to check lint, source security rules, types, tests, builds and dependency audits. The earlier container verification is recorded in `docs/FOUNDATION_VERIFICATION.md`. The approved research brief and slide-level acceptance plan are in `docs/MASTER_REQUIREMENTS.md` and `docs/VISION_TRACEABILITY.md`.

## Public site

Open /en, /hi or /mr. Guide search uses text entered in the browser. It does not upload symptoms or create a problem request. The catalogue and approved editorial read path live in apps/web/content. Keep all three languages together when editing a trade, guide or policy. The staff content manager is a later phase.

The manifest and service worker provide installation metadata and a multilingual offline page. The worker caches only that static page. Set SKILLSETU_PUBLIC_ORIGIN to the reviewed public HTTPS origin before building for deployment. For a Docker build, supply it as the build argument of the same name. Local builds default to http://localhost:3000.

```powershell
npm.cmd run build --workspace @skillsetu/web
npx.cmd playwright install --only-shell chromium
npx.cmd playwright test -c playwright.public.config.ts
```

The public browser suite uses the built web app on loopback port 55176. It covers guide search, translated routes, accessible page samples, responsive width, offline navigation and sitemap/404 behavior. Owner-supplied grievance contact details, operating terms, fees and policy/legal review are required before a transactional launch. [Official DPDP rules and enforcement timeline](https://www.meity.gov.in/documents/act-and-policies/digital-personal-data-protection-rules-2025-gDOxUjMtQWa?pageTitle=Digital-Personal-Data-Protection-Rules-2025)

## Phase 3 local accounts

Run the following from the v2 root. On an existing v2 stack, back up the v2 database before upgrading. The migration runs as a one-shot Compose service.

~~~powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/init-local.ps1
docker compose -p skillsetu_v2 up -d --build --wait
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/test-identity.ps1
~~~

Open http://127.0.0.1:3000/en/account for a customer or professional account and http://127.0.0.1:5174 for staff. The API readiness URL is http://127.0.0.1:4100/api/v1/ready. See [identity operations](docs/PHASE_3_AUTH.md) for local OTP delivery, staff provisioning, test isolation and secure deployment requirements.

## Phase 4 professional onboarding

Open Professional application from a verified professional account. Local evidence uses a private MinIO bucket, application encryption and ClamAV. Allow the scanner to become healthy before uploading. Existing installations must run scripts/init-identity.ps1 to generate the two new secrets and back up the v2 database before applying migration 002. See [professional onboarding and verification](docs/PHASE_4_ONBOARDING.md).

## Full demo (UI aligned with the Review-2 design)

The website, customer and professional workspaces, and the staff console share one design system in `packages/ui`. To start the stack, load demo accounts and follow a ten-minute walkthrough, see [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md). In short:

~~~powershell
docker compose -p skillsetu_v2 up -d --build --wait
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/init-demo.ps1
~~~

Then open http://127.0.0.1:3000/en (website) and http://127.0.0.1:5174 (staff).
