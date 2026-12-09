# Loads local demonstration data into the v2 Compose database (development only).
# Creates a demo administrator TOTP secret in .env if missing, then runs the seed.
# -SecretOnly adds the secret and stops (scripts/setup-dev.ps1 then seeds from the host).
param([switch]$SecretOnly)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$path=Join-Path $root '.env'
if (!(Test-Path -LiteralPath $path)) {throw 'Run scripts/init-local.ps1 and scripts/init-identity.ps1 first.'}
$existing=[IO.File]::ReadAllText($path)
if ($existing -notmatch '(?m)^DEMO_STAFF_TOTP_SEED=[A-Z2-7]{32,}') {
    $alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
    $rng=[Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $bytes=New-Object byte[] 32
        $rng.GetBytes($bytes)
        $seed=-join ($bytes | ForEach-Object { $alphabet[$_ % 32] })
    } finally {$rng.Dispose()}
    $existing=[Text.RegularExpressions.Regex]::Replace($existing,'(?m)^DEMO_STAFF_TOTP_SEED=.*\r?\n?','')
    [IO.File]::WriteAllText($path,$existing.TrimEnd()+[Environment]::NewLine+'DEMO_STAFF_TOTP_SEED='+$seed+[Environment]::NewLine)
    Write-Host 'Added DEMO_STAFF_TOTP_SEED to .env (local demo administrator only).'
}
if ($SecretOnly) { return }
Push-Location $root
try {
    docker compose -p skillsetu_v2 --profile demo build seed
    if ($LASTEXITCODE -ne 0) { throw 'Seed image build failed' }
    docker compose -p skillsetu_v2 --profile demo run --rm seed
    if ($LASTEXITCODE -ne 0) { throw 'Demo seeding failed' }
} finally { Pop-Location }
Write-Host ''
Write-Host 'Web:   http://127.0.0.1:3000/en   (use 127.0.0.1, not localhost)'
Write-Host 'Admin: http://127.0.0.1:5174      (code: scripts/demo-staff-code.ps1)'
