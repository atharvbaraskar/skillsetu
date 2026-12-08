param([string]$BackupPath)
$ErrorActionPreference='Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
$name='skillsetu-v2-identity-test-'+[Guid]::NewGuid().ToString('N')
$rng=[Security.Cryptography.RandomNumberGenerator]::Create()
$bytes=New-Object byte[] 32
$rng.GetBytes($bytes)
$env:POSTGRES_PASSWORD=[BitConverter]::ToString($bytes).Replace('-','')
$rng.GetBytes($bytes)
$env:RUNTIME_DB_PASSWORD=[BitConverter]::ToString($bytes).Replace('-','')
$rng.Dispose()
$env:PGPASSWORD=$env:POSTGRES_PASSWORD
$env:PGDATABASE='skillsetu_phase3_test'
$env:PGUSER='postgres'
$env:PGHOST='127.0.0.1'
docker --context desktop-linux run --detach --rm --name $name --tmpfs /var/lib/postgresql/data -e POSTGRES_PASSWORD -e POSTGRES_DB=skillsetu_phase3_test -p 127.0.0.1::5432 postgis/postgis:16-3.5
if($LASTEXITCODE){throw 'Could not launch the disposable test server'}
try{
  $mapping=docker --context desktop-linux port $name 5432/tcp
  $env:PGPORT=$mapping.Split(':')[-1]
  for($i=0;$i -lt 60;$i++){
    docker --context desktop-linux exec $name pg_isready -h 127.0.0.1 -d skillsetu_phase3_test -q
    if($LASTEXITCODE -eq 0){break}
    Start-Sleep -Seconds 1
  }
  if($BackupPath){
    $saved=(Resolve-Path -LiteralPath $BackupPath).Path
    docker --context desktop-linux cp $saved "${name}:/tmp/prephase.dump"
    if($LASTEXITCODE){throw 'Could not stage the v2 backup in the test container'}
    docker --context desktop-linux exec $name createdb -U postgres -T template0 restore_check
    if($LASTEXITCODE){throw 'Could not prepare isolated restore database'}
    docker --context desktop-linux exec $name pg_restore --exit-on-error --no-owner --no-acl -U postgres -d restore_check /tmp/prephase.dump
    if($LASTEXITCODE){throw 'Restore failed'}
    docker --context desktop-linux exec $name psql -U postgres -d restore_check -v ON_ERROR_STOP=1 -c 'SELECT PostGIS_Version()'
    if($LASTEXITCODE){throw 'Restored PostGIS unavailable'}
  }
  npm.cmd run build -w @skillsetu/api
  if($LASTEXITCODE){throw 'Build failed'}
  node node_modules/tsx/dist/cli.mjs --test --test-concurrency=1 services/api/test/identity.integration.ts services/api/test/onboarding.integration.ts
  if($LASTEXITCODE){throw 'Identity integration failed'}
}finally{docker --context desktop-linux stop $name | Out-Null}
