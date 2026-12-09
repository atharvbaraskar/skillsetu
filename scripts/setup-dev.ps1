# One-time setup of a fresh clone for development (Windows PowerShell, repo root).
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup-dev.ps1
# Safe to run again: it keeps an existing .env, database and demo data.
# Runs only PostgreSQL/PostGIS and the AI service in Docker; the API, website and staff
# console run on Windows (scripts/start-dev.ps1), which works on 8 GB laptops.
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)

function Step($text) { Write-Host ''; Write-Host "== $text" -ForegroundColor Cyan }
function Need($ok, $message) { if (-not $ok) { throw $message } }

Step 'Checking tools'
$node = (& node --version) 2>$null
Need ($node -match '^v(22|24)\.') "Node.js 22 or 24 is required (found: $node). Install it from https://nodejs.org."
Write-Host "Node $node"
& docker version --format '{{.Server.Version}}' | Out-Null
Need ($LASTEXITCODE -eq 0) 'Docker Desktop is not running. Start it and wait for "Engine running".'
foreach ($port in 3000, 4100, 5174, 5433, 8100) {
  $busy = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
  if ($busy -and -not (docker ps --filter "publish=$port" --filter 'name=skillsetu_v2' -q)) {
    Write-Warning "Port $port is already in use by another program (PID $($busy[0].OwningProcess)). Stop it before starting SkillSetu."
  }
}

if (-not (Test-Path .env) -and (docker volume ls -q --filter name=^skillsetu_v2_v2_db$)) {
  throw @'
This laptop already has a SkillSetu database (Docker volume skillsetu_v2_v2_db) from an
older copy of the project. That database only accepts the password in the older copy's .env.
Either run this script inside that older folder (git fetch; git switch feat/ui-polish-and-otp),
or copy the older folder's .env into this folder, then run this script again.
Do not delete the volume unless you are sure its data is not needed.
'@
}

Step 'Local secrets (.env) and npm packages'
& "$PSScriptRoot\init-local.ps1"          # creates .env if missing, runs npm ci, adds identity secrets
& "$PSScriptRoot\init-demo.ps1" -SecretOnly  # adds the demo staff sign-in secret if missing

Step 'Database and AI service (Docker)'
$env:COMPOSE_PARALLEL_LIMIT = '1'
docker compose -p skillsetu_v2 up -d --no-deps --build --wait --wait-timeout 300 db ai
Need ($LASTEXITCODE -eq 0) 'The database or AI container did not become healthy. Run: docker compose -p skillsetu_v2 logs db ai'

Step 'Database migrations'
& powershell -NoProfile -ExecutionPolicy Bypass -File "$PSScriptRoot\run-api-host.ps1" -Migrate
Need ($LASTEXITCODE -eq 0) 'Migrations failed (see the message above).'

Step 'Demo accounts and professionals'
& powershell -NoProfile -ExecutionPolicy Bypass -File "$PSScriptRoot\run-api-host.ps1" -Seed
Need ($LASTEXITCODE -eq 0) 'Demo seeding failed (see the message above).'

Step 'Building the website and staff console'
$env:NEXT_TELEMETRY_DISABLED = '1'
# Public support contact shown on the Contact page; read at build time, empty means "coming soon".
foreach ($line in Get-Content .env) {
  if ($line -match '^(SUPPORT_EMAIL|SUPPORT_PHONE)=(.*)$') { Set-Item "env:$($Matches[1])" $Matches[2] }
}
$env:NODE_OPTIONS = '--max-old-space-size=1024'
npm run build --workspace @skillsetu/web
Need ($LASTEXITCODE -eq 0) 'Website build failed.'
npm run build --workspace @skillsetu/admin
Need ($LASTEXITCODE -eq 0) 'Staff console build failed.'
Remove-Item Env:NODE_OPTIONS

Write-Host ''
Write-Host 'Setup complete. Start everything with:' -ForegroundColor Green
Write-Host '  powershell -NoProfile -ExecutionPolicy Bypass -File scripts/start-dev.ps1'
