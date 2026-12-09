# Checks real email delivery with your own SMTP account (for example a Gmail app password).
# Put SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and MAIL_FROM in .env first (never in Git or chat), then:
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check-smtp.ps1 -To you@example.com
# Gmail: SMTP_HOST=smtp.gmail.com, SMTP_PORT=587, SMTP_USER=<your gmail>, SMTP_PASS=<16-letter app password>,
# MAIL_FROM="SkillSetu <your gmail>". To use it in the app afterwards, also set OTP_PROVIDER=smtp.
param([Parameter(Mandatory = $true)][string]$To)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
if (-not (Test-Path .env)) { throw 'No .env file. Run scripts/setup-dev.ps1 first.' }
foreach ($line in Get-Content .env) {
  if ($line -match '^(SMTP_HOST|SMTP_PORT|SMTP_USER|SMTP_PASS|MAIL_FROM)=(.*)$') { Set-Item "env:$($Matches[1])" $Matches[2].Trim('"') }
}
$env:CHECK_TO = $To
try {
  & node node_modules/tsx/dist/cli.mjs scripts/check-smtp.mjs
  exit $LASTEXITCODE
} finally {
  Remove-Item Env:SMTP_PASS, Env:CHECK_TO -ErrorAction SilentlyContinue
}
