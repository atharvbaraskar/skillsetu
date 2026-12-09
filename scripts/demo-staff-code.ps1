# Prints the current six-digit sign-in code for the local demo administrator.
# Development only; real staff use an authenticator app.
# Runs inside the api container when it is up; otherwise on the host with tsx.
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$line=Get-Content -LiteralPath (Join-Path $root '.env') | Where-Object { $_ -match '^DEMO_STAFF_TOTP_SEED=' } | Select-Object -First 1
if (!$line) { throw 'Run scripts/init-demo.ps1 first.' }
$seed=$line.Substring('DEMO_STAFF_TOTP_SEED='.Length).Trim()
Push-Location $root
try {
    # Any failure to ask Docker (not installed, no compose plugin on PATH) means "use the host".
    $running = $null
    try { $running = & docker compose -p skillsetu_v2 ps --status running --services 2>$null | Where-Object { $_ -eq 'api' } } catch { $running = $null }
    if ($running) {
        docker compose -p skillsetu_v2 exec -T -e NODE_ENV=development -e DEMO_STAFF_TOTP_SEED=$seed api node services/api/dist/staff-code.mjs
    } else {
        # Host-run API (scripts/run-api-host.ps1): compute the code locally with tsx.
        $env:NODE_ENV='development'; $env:DEMO_STAFF_TOTP_SEED=$seed
        & node node_modules/tsx/dist/cli.mjs services/api/src/staff-code.ts
        Remove-Item Env:DEMO_STAFF_TOTP_SEED
    }
    if ($LASTEXITCODE -ne 0) { throw 'Could not get a code. Start the api container (docker compose -p skillsetu_v2 up -d --no-deps api) or run npm ci for the host tools.' }
} finally { Pop-Location }
