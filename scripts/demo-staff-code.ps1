# Prints the current six-digit sign-in code for the local demo administrator.
# Development only; real staff use an authenticator app.
# Runs inside the running api container, so no local npm install is needed.
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$line=Get-Content -LiteralPath (Join-Path $root '.env') | Where-Object { $_ -match '^DEMO_STAFF_TOTP_SEED=' } | Select-Object -First 1
if (!$line) { throw 'Run scripts/init-demo.ps1 first.' }
$seed=$line.Substring('DEMO_STAFF_TOTP_SEED='.Length).Trim()
Push-Location $root
try {
    docker compose -p skillsetu_v2 exec -T -e NODE_ENV=development -e DEMO_STAFF_TOTP_SEED=$seed api node services/api/dist/staff-code.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Could not get a code. Is the api container running? docker compose -p skillsetu_v2 up -d --no-deps api' }
} finally { Pop-Location }
