$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
foreach ($task in @('lint','typecheck','test','build')) {
    npm run $task
    if ($LASTEXITCODE -ne 0) { throw "npm $task failed; stop phase." }
}
npm audit --audit-level=high
if ($LASTEXITCODE -ne 0) { throw 'npm security gate failed.' }
Push-Location services/ai
try {
    if (-not (Test-Path .venv\Scripts\python.exe)) { py -3.13 -m venv .venv; if ($LASTEXITCODE -ne 0) { throw 'Python 3.13 required.' } }
    if (-not (Test-Path requirements-lock.txt) -or -not (Test-Path requirements-dev-lock.txt)) { throw 'Run scripts/init-python.ps1 first.' }
    & .\.venv\Scripts\python.exe -m pip install -r requirements-dev-lock.txt
    if ($LASTEXITCODE -ne 0) { throw 'Python dependencies failed.' }
    & .\.venv\Scripts\python.exe -m ruff check app tests
    if ($LASTEXITCODE -ne 0) { throw 'Python lint failed.' }
    & .\.venv\Scripts\python.exe -m ruff check --select S app ../../scripts
    if ($LASTEXITCODE -ne 0) { throw 'Python source security scan failed.' }
    & .\.venv\Scripts\python.exe -m unittest discover -s tests -v
    if ($LASTEXITCODE -ne 0) { throw 'Python tests failed.' }
    & .\.venv\Scripts\python.exe -m pip_audit -r requirements-lock.txt
    if ($LASTEXITCODE -ne 0) { throw 'Python security gate failed.' }
} finally { Pop-Location }
Write-Host 'Local source quality gates passed. Docker and remote CI still need verification.'
