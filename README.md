# SkillSetu 2.0 — Phase 1 engineering foundation

Separate greenfield repository. This is a local engineering preview, not the marketplace or a production deployment. Phase 0 documents are included. The legacy project, its Docker container and database are not used.

## Requirements

- Windows PowerShell, Git, Docker Desktop with Compose v2.
- Node.js 22.13+ (22.x) or 24.x LTS, npm 10 or later. CI targets both Node majors.
- Python 3.13 with the Windows `py` launcher.
- Internet access to npm, PyPI and the container registries. No external provider credentials required.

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

Web: http://127.0.0.1:3000 (engineering preview with original logo). Admin: http://127.0.0.1:5174 (separate, empty development preview, no staff data or operations). API: port 4100; AI: port 8100; PostgreSQL: 5433; Redis: 6380; object storage: 9100; console: 9101. Health routes check process liveness only; they do not establish that the API uses the database. Database schema, auth, queues and other business logic begin in later phases. Redis and MinIO are strictly local development services. Do not expose them publicly. The admin container serves the Vite build through unprivileged Nginx. The web container runs the standalone Next.js server.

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
