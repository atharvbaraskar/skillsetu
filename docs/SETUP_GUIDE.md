# Setup guide: SkillSetu on a Windows laptop

Taking over the project? After this setup, read [HANDOVER.md](HANDOVER.md).

This guide covers setting up the current SkillSetu work for development.

The newest work is on the **`feat/phase-j-deploy`** branch, not on `main`. `main` still has the older Phase 4 code. This branch contains all of `main`, Om's `feat/ui-polish-and-otp` and every later phase (Q, B–K), the external demo and the delivery-style tracking.

**How far this has been checked:**
- The setup was last run end to end on a fresh clone of `feat/ui-polish-and-otp` (9 December): migrations 001–007 applied, demo data loaded and re-ran without errors, both apps built, and type checks and unit tests passed.
- `feat/phase-j-deploy` (migrations 001–023) runs on Atharv's laptop, where an older database was upgraded in place. It has not yet been set up on a fresh laptop. Tell Atharv if any step below fails.

## 1. Install once

- Git, and Git Bash (installed with Git for Windows)
- Node.js 22 or 24 LTS (`node --version`)
- Docker Desktop. Start it and wait for **Engine running**.
- Optional: Python 3.13, only to run the AI unit tests outside Docker

## 2. Get the code

New clone:

```powershell
git clone https://github.com/atharvbaraskar/skillsetu.git
Set-Location skillsetu
git switch feat/phase-j-deploy
```

Existing clone:

```powershell
git fetch origin
git switch feat/phase-j-deploy
git pull
```

If you previously ran the full Docker stack, stop only its app containers. They use the same ports. This keeps your database:

```powershell
docker compose -p skillsetu_v2 stop api web admin
```

## 3. One-time setup (about 5–10 minutes)

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup-dev.ps1
```

The script does the following:

- Creates `.env` with random local secrets. It never prints them, and it keeps an existing `.env`.
- Runs `npm ci`.
- Starts **only** the database and AI service in Docker.
- Applies migrations and loads demo data.
- Builds the website and staff console.

You can run it again safely. It keeps your data.

## 4. Start it (every day)

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/start-dev.ps1        # built apps, lighter on memory
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/start-dev.ps1 -Dev   # hot reload while you edit code
```

Three windows open: API (:4100), website (:3000) and staff console (:5174). Close a window to stop that app.

- Website: http://127.0.0.1:3000/en. Use **127.0.0.1**; `localhost` redirects there because the session cookie belongs to 127.0.0.1.
- Staff console: http://127.0.0.1:5174

| Role | Email | Password |
|---|---|---|
| Customer | customer.demo@skillsetu.local | DemoCustomer123! |
| Professional | rahul.patil.demo@skillsetu.local | DemoWorker123! |
| Staff | admin.demo@skillsetu.local | DemoAdminPass2026! |

For the staff sign-in code, run `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/demo-staff-code.ps1`. Each code is valid for about 30 seconds.

Sign-up codes do not go to a real inbox. They appear in the yellow **Development mailbox** box on the account page.

Each email and each phone number can belong to only one account. If either is already registered, sign-up sends nothing, on purpose: the page must not reveal who has an account. A hint under the code box says so. Log in instead, or use another email and number.

**Real email codes (optional).** To send email codes to a real inbox, add your own Gmail app password to your `.env`: `OTP_PROVIDER=smtp`, `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_USER`, `SMTP_PASS` (the 16-letter app password, no spaces, no quotes) and `MAIL_FROM=SkillSetu <you@gmail.com>`. Restart the API. Phone codes still show on screen. For the browser tests, start the API with `scripts/run-api-host.ps1 -LocalMailbox`, so codes show on screen again without editing `.env`.

## 4b. The external demo

`docs/DEMO_SCRIPT.md` §3b is the eight-minute customer journey: sign-up with an email code, booking "as soon as possible", the live tracking map, payment, receipt and review. Before showing it, check as Rahul that **Overview → Online for urgent jobs** is on. A recorded backup is made with `tests/e2e/demo-journey.spec.ts` (see §3b).

## 5. After pulling new commits

```powershell
npm ci                                                                                   # if package-lock.json changed
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-api-host.ps1 -Migrate    # if infra/migrations changed
npm run build --workspace @skillsetu/web; npm run build --workspace @skillsetu/admin      # not needed with -Dev
docker compose -p skillsetu_v2 up -d --no-deps --build ai                                # if services/ai changed
```

## 6. Checks before you push

```powershell
npm run lint; npm run typecheck; npm test
npx playwright install chromium                     # first time only
npx playwright test -c playwright.public.config.ts  # public pages and accessibility (starts its own server)
```

The full-stack browser tests need the app running (`start-dev.ps1`). If your `.env` sends real email (`OTP_PROVIDER=smtp`), restart the API with `scripts/run-api-host.ps1 -LocalMailbox` first, because the tests read codes from the screen. Run them in Git Bash:

```sh
sh scripts/run-e2e-stack.sh     # 26 files, one at a time with a one-minute pause between files, about 40 minutes
```

The pause keeps one laptop under the API's per-IP limits (120 requests a minute). Do not raise those limits to make tests pass.

API integration tests (all 18 suites, on a throwaway database that is deleted afterwards; needs Docker), in Git Bash:

```sh
npm run build --workspace @skillsetu/api
bash scripts/integration.sh                                   # or INT_TESTS=payments.integration.ts bash scripts/integration.sh
```

Other checks used in the test report:

| Check | Command (Git Bash) | Needs |
|---|---|---|
| Every page: headers, CSP, axe, 390 px screenshots | `npx playwright test -c playwright.stack.config.ts tests/e2e/sweep.spec.ts` | the app running |
| Worker lifecycle with real uploads | `npx playwright test -c playwright.stack.config.ts tests/e2e/worker-lifecycle.spec.ts` | storage and the virus scanner: `docker start skillsetu_v2-storage-1` and `docker compose -p skillsetu_v2 up -d --no-deps scanner` |
| Real upload path (ClamAV, encryption, AI findings) | `node node_modules/tsx/dist/cli.mjs scripts/upload-check.ts` | storage, scanner and AI running |
| Speed (p95 under 300 ms) | start a second API with raised limits (`scripts/run-api-host.ps1 -ApiPort 4110` after setting `RATE_LIMIT_*_PER_MINUTE` high), then `node scripts/perf.mjs` | the API and database |
| Database documentation | `bash scripts/docs/make-db-doc.sh` | Docker |

Sign-up is limited to 8 per IP in 15 minutes and staff sign-in to 12 per account, so space out repeated runs; the specs reuse sessions to stay under the limits.

AI tests (optional, needs Python 3.13):

```powershell
Set-Location services/ai; py -3.13 -m venv .venv; .venv\Scripts\python -m pip install -r requirements-dev-lock.txt
.venv\Scripts\python -m unittest discover -s tests
```

## 7. Rules

- Never commit `.env`. It holds your local secrets. Each laptop has its own.
- Never run `docker compose down -v`. It deletes the database volume. Use `docker compose -p skillsetu_v2 stop`.
- Work on a feature branch and open a pull request. Read AGENTS.md and docs/PROJECT_STATE.md first.
- Each laptop has its own local data. Accounts you create are not shared with teammates. The demo accounts are recreated by setup.

## 8. Troubleshooting

| Symptom | Fix |
|---|---|
| "Cannot reach the SkillSetu service" | The API window is closed or crashed. Run `start-dev.ps1` again. |
| Every page waits about 10 s, then fails (API log shows 503) | The database is stuck in Docker. Quit Docker Desktop, run `wsl --shutdown`, then start Docker again. Your data is kept. |
| Port 3000, 4100, 5174, 5433 or 8100 is in use | Another program or an old SkillSetu container holds the port. Stop it (see section 2). |
| Signed in, then signed out after a refresh | Open the site on `127.0.0.1`, not `localhost`. |
| Browser tests fail with 429 or "Too many attempts" | Per-IP limits. Wait 15 minutes, or run `scripts/run-e2e-stack.sh` instead of all files at once. |
| setup-dev says "This laptop already has a SkillSetu database", or migrations fail with "password authentication failed" | An older copy of the project created the database with its own `.env` password. Run setup in that older folder (`git fetch; git switch feat/phase-j-deploy`), or copy its `.env` into the new folder. Do not delete the volume. |
| Out of memory on an 8 GB laptop | Close other browsers, VS Code windows and apps you don't need. Use `start-dev.ps1` without `-Dev`. For browser tests, cap the test runner: `$env:NODE_OPTIONS='--max-semi-space-size=2 --max-old-space-size=384'`. |
| Integration tests: "ports are not available" for 55433 | Windows has reserved that port (`netsh int ipv4 show excludedportrange protocol=tcp`). Use another: `INT_PORT=56433 bash scripts/integration.sh`. |
| The demo ride moves in a straight line, not on roads | The road route needs internet (the free OSRM router). It falls back to a straight line by design; `ROUTING_URL=off` in `.env` turns routing off. |
