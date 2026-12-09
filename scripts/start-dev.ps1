# Starts SkillSetu for development after scripts/setup-dev.ps1 (Windows PowerShell, repo root).
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/start-dev.ps1        # built apps (light)
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/start-dev.ps1 -Dev   # hot reload while coding
# Opens one window each for the API, website and staff console. Close a window to stop it.
# Docker keeps the database and AI service running; stop them with
#   docker compose -p skillsetu_v2 stop     (never add "down -v": that deletes the database)
param([switch]$Dev)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
if (-not (Test-Path .env)) { throw 'Run scripts/setup-dev.ps1 first.' }

docker compose -p skillsetu_v2 up -d --no-deps --wait --wait-timeout 180 db ai
if ($LASTEXITCODE -ne 0) { throw 'The database or AI container did not start. Is Docker Desktop running?' }

function Open-Window($title, $command) {
  $script = "`$Host.UI.RawUI.WindowTitle = '$title'; Set-Location '$root'; $command"
  Start-Process powershell -ArgumentList '-NoExit', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', $script | Out-Null
}

Open-Window 'SkillSetu API :4100' "& '$root\scripts\run-api-host.ps1'"
if ($Dev) {
  Open-Window 'SkillSetu web :3000 (dev)' "`$env:NEXT_TELEMETRY_DISABLED='1'; npm run dev --workspace @skillsetu/web"
  Open-Window 'SkillSetu staff :5174 (dev)' 'npm run dev --workspace @skillsetu/admin'
} else {
  if (-not (Test-Path apps/web/.next/BUILD_ID)) { throw 'The website is not built yet. Run scripts/setup-dev.ps1 or: npm run build --workspace @skillsetu/web' }
  Open-Window 'SkillSetu web :3000' "`$env:NEXT_TELEMETRY_DISABLED='1'; Set-Location apps/web; npx next start --hostname 127.0.0.1 --port 3000"
  Open-Window 'SkillSetu staff :5174' 'Set-Location apps/admin; npx vite preview --host 127.0.0.1 --port 5174 --strictPort'
}

Write-Host 'Waiting for the API, website and staff console...'
$urls = @{ 'API' = 'http://127.0.0.1:4100/api/v1/ready'; 'Website' = 'http://127.0.0.1:3000/en'; 'Staff console' = 'http://127.0.0.1:5174/' }
foreach ($name in $urls.Keys) {
  $ok = $false
  for ($i = 0; $i -lt 90 -and -not $ok; $i++) {
    try { $ok = (Invoke-WebRequest -UseBasicParsing -TimeoutSec 5 $urls[$name]).StatusCode -eq 200 } catch { Start-Sleep -Seconds 2 }
  }
  if ($ok) { Write-Host "  $name ready" -ForegroundColor Green } else { Write-Warning "$name did not answer at $($urls[$name]); check its window." }
}
Write-Host ''
Write-Host 'Website:       http://127.0.0.1:3000/en   (use 127.0.0.1, not localhost)'
Write-Host 'Staff console: http://127.0.0.1:5174      (sign-in code: scripts/demo-staff-code.ps1)'
Write-Host 'Demo logins:   docs/DEMO_SCRIPT.md section 2'
