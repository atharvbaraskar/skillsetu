$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
if (-not (Test-Path package.json)) { throw 'Run from the SkillSetu v2 repository.' }
if (-not (Test-Path .env)) {
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $a = New-Object byte[] 32; $b = New-Object byte[] 32
        $rng.GetBytes($a); $rng.GetBytes($b)
        $db = [BitConverter]::ToString($a).Replace('-','').ToLowerInvariant()
        $storage = [BitConverter]::ToString($b).Replace('-','').ToLowerInvariant()
        $content = "POSTGRES_PASSWORD=$db`nMINIO_ROOT_USER=skillsetu_local`nMINIO_ROOT_PASSWORD=$storage`n"
        [System.IO.File]::WriteAllText((Join-Path (Get-Location) '.env'),$content,[System.Text.UTF8Encoding]::new($false))
    } finally { $rng.Dispose() }
    Write-Host 'Created local .env without printing credentials.'
} else { Write-Host 'Existing .env preserved.' }
if (-not (Test-Path package-lock.json)) {
    npm install --package-lock-only --ignore-scripts
    if ($LASTEXITCODE -ne 0) { throw 'Lockfile generation failed.' }
}
npm ci
if ($LASTEXITCODE -ne 0) { throw 'npm ci failed.' }

& "$PSScriptRoot\init-identity.ps1"
