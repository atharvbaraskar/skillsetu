# Low-memory development: run the API (or its migration) on Windows against the Docker
# database on 127.0.0.1:5433, instead of building the api image. Reads secrets from .env
# at runtime and never prints them.
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-api-host.ps1            # API on :4100
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-api-host.ps1 -Migrate   # apply migrations
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-api-host.ps1 -Seed      # load demo data (idempotent)
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-api-host.ps1 -SeedVideo # 3 synthetic video applications (needs storage)
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-api-host.ps1 -LocalMailbox # codes on screen even if .env sends real email (browser tests)
param([switch]$Migrate, [switch]$Seed, [switch]$SeedVideo, [switch]$LocalMailbox, [int]$DbPort = 5433, [int]$ApiPort = 4100)
Set-Location (Split-Path $PSScriptRoot -Parent)
$vars = @{}
foreach ($line in Get-Content .env) {
  if ($line -match '^\s*([A-Z_][A-Z0-9_]*)=(.*)$') { $vars[$Matches[1]] = $Matches[2] }
}
$env:PGHOST = '127.0.0.1'; $env:PGPORT = "$DbPort"; $env:PGDATABASE = 'skillsetu_v2'
if ($Migrate) {
  $env:PGUSER = 'skillsetu_v2'; $env:PGPASSWORD = $vars['POSTGRES_PASSWORD']
  $env:RUNTIME_DB_PASSWORD = $vars['RUNTIME_DB_PASSWORD']
  & node node_modules/tsx/dist/cli.mjs services/api/src/migrate.ts up
  exit $LASTEXITCODE
}
if ($Seed) {
  # Same as the Compose "seed" service, without building the api image.
  $env:PGUSER = 'skillsetu_v2'; $env:PGPASSWORD = $vars['POSTGRES_PASSWORD']
  $env:NODE_ENV = 'development'; $env:SEED_DEMO = 'yes'
  $env:AUTH_KEY = $vars['AUTH_KEY']; $env:DEMO_STAFF_TOTP_SEED = $vars['DEMO_STAFF_TOTP_SEED']
  & node node_modules/tsx/dist/cli.mjs services/api/src/seed.ts
  exit $LASTEXITCODE
}
if ($SeedVideo) {
  $env:PGUSER = 'skillsetu_v2'; $env:PGPASSWORD = $vars['POSTGRES_PASSWORD']
  $env:EVIDENCE_KEY = $vars['EVIDENCE_KEY']; $env:EVIDENCE_STORE_PASSWORD = $vars['EVIDENCE_STORE_PASSWORD']
  $env:EVIDENCE_ENDPOINT = 'http://127.0.0.1:9100'
  & node node_modules/tsx/dist/cli.mjs scripts/seed-demo-video.ts
  exit $LASTEXITCODE
}
$env:PGUSER = 'skillsetu_v2_app'; $env:PGPASSWORD = $vars['RUNTIME_DB_PASSWORD']
foreach ($k in 'EVIDENCE_KEY','EVIDENCE_STORE_PASSWORD','AUTH_KEY','OTP_PROVIDER','SMTP_HOST','SMTP_PORT','SMTP_USER','SMTP_PASS','MAIL_FROM','RATE_LIMIT_ANON_PER_MINUTE','RATE_LIMIT_ACCOUNT_PER_MINUTE','RATE_LIMIT_IP_CEILING_PER_MINUTE','ROUTING_URL') {
  if ($vars[$k]) { Set-Item "env:$k" $vars[$k] }
}
# The browser tests sign up @skillsetu.local addresses and read codes from the development mailbox,
# so they need local codes even when .env sends real email (OTP_PROVIDER=smtp).
if ($LocalMailbox) { $env:OTP_PROVIDER = 'local-mailbox' }
if (-not $env:OTP_PROVIDER) { $env:OTP_PROVIDER = 'local-mailbox' }
$env:WEB_ORIGIN = 'http://127.0.0.1:3000'; $env:STAFF_ORIGIN = 'http://127.0.0.1:5174'
$env:NODE_ENV = 'development'; $env:AI_ORIGIN = 'http://127.0.0.1:8100'; $env:DEV_MAILBOX = 'on'; $env:DEMO_TOOLS = 'on'
# Private storage published by Compose on 127.0.0.1:9100 (start it with: docker start skillsetu_v2-storage-1).
$env:EVIDENCE_ENDPOINT = 'http://127.0.0.1:9100'
# The virus scanner published by Compose on 127.0.0.1:3310 (docker compose up -d scanner).
$env:CLAMAV_HOST = '127.0.0.1'; $env:CLAMAV_PORT = '3310'
$env:HOST = '127.0.0.1'; $env:PORT = "$ApiPort"
$env:NODE_OPTIONS = '--max-old-space-size=400'
& node node_modules/tsx/dist/cli.mjs services/api/src/server.ts
