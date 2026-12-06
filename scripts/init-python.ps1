param([switch]$Refresh)

$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
Push-Location services/ai
try {
    if ($Refresh -or -not (Test-Path requirements-lock.txt) -or -not (Test-Path requirements-dev-lock.txt)) {
        $temp = Join-Path ([System.IO.Path]::GetTempPath()) ('skillsetu-lock-' + [Guid]::NewGuid().ToString('N'))
        try {
            py -3.13 -m venv $temp
            if ($LASTEXITCODE -ne 0) { throw 'Python 3.13 is required.' }
            $python = Join-Path $temp 'Scripts\python.exe'
            & $python -m pip install -r requirements.txt
            if ($LASTEXITCODE -ne 0) { throw 'Runtime dependencies failed.' }
            $runtime = & $python -m pip freeze
            if ($LASTEXITCODE -ne 0) { throw 'Runtime lock failed.' }
            & $python -m pip install -r requirements-dev.txt
            if ($LASTEXITCODE -ne 0) { throw 'Development dependencies failed.' }
            $dev = & $python -m pip freeze
            if ($LASTEXITCODE -ne 0) { throw 'Development lock failed.' }
            $utf8 = [System.Text.UTF8Encoding]::new($false)
            [System.IO.File]::WriteAllLines((Join-Path (Get-Location) 'requirements-lock.txt'), [string[]]$runtime, $utf8)
            [System.IO.File]::WriteAllLines((Join-Path (Get-Location) 'requirements-dev-lock.txt'), [string[]]$dev, $utf8)
            Write-Host 'Python runtime and development dependency locks generated.'
        } finally { if (Test-Path $temp) { Remove-Item -LiteralPath $temp -Recurse -Force } }
    } else { Write-Host 'Existing Python lockfiles preserved.' }
} finally { Pop-Location }
