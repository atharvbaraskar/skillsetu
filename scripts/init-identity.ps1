$ErrorActionPreference='Stop'
$path=Join-Path (Split-Path -Parent $PSScriptRoot) '.env'
if (!(Test-Path -LiteralPath $path)) {throw 'Initialize the local .env first.'}
$existing=[IO.File]::ReadAllText($path)
$rng=[Security.Cryptography.RandomNumberGenerator]::Create()
try {
    foreach($key in 'AUTH_KEY','RUNTIME_DB_PASSWORD','EVIDENCE_KEY','EVIDENCE_STORE_PASSWORD'){
        if($existing -notmatch "(?m)^$key="){
            $bytes=New-Object byte[] 32
            $rng.GetBytes($bytes)
            $value=[BitConverter]::ToString($bytes).Replace('-','').ToLowerInvariant()
            [IO.File]::AppendAllText($path,[Environment]::NewLine+$key+'='+$value+[Environment]::NewLine)
        }
    }
} finally {$rng.Dispose()}
