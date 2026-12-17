param([ValidateSet("start","stop","status")]$Action = "start")
$ErrorActionPreference = "Stop"
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot "..\.."))
$bin = Join-Path $PSScriptRoot "node_modules\@embedded-postgres\windows-x64\native\bin"
$dir = Join-Path $root ".pgdata"
$config = Join-Path $root ".local\postgres.env"
if (!(Test-Path "$bin\pg_ctl.exe")) {
    Push-Location $PSScriptRoot
    try { npm.cmd ci --ignore-scripts --no-audit --no-fund } finally { Pop-Location }
}
if ($Action -ne "start") {
    & "$bin\pg_ctl.exe" -D $dir $Action
    exit $LASTEXITCODE
}
if (!(Test-Path "$dir\PG_VERSION")) {
    New-Item -Path "$root\.local" -ItemType Directory -Force | Out-Null
    $pw = [guid]::NewGuid().ToString("N") + [guid]::NewGuid().ToString("N")
    $pwFile = Join-Path $root ".local\initdb-secret.local"
    $pw | Set-Content -LiteralPath $pwFile -Encoding ascii
    try {
        & "$bin\initdb.exe" -D $dir -U pluralens --encoding=UTF8 --locale=C --auth=scram-sha-256 --pwfile=$pwFile
    } finally { Clear-Content -LiteralPath $pwFile }
    if ($LASTEXITCODE) { throw "initdb failed" }
    "DATABASE_URL=postgresql://pluralens:$pw@127.0.0.1:55476/postgres" | Set-Content -LiteralPath $config -Encoding ascii
}
& "$bin\pg_ctl.exe" -D $dir status
if ($LASTEXITCODE) {
    & "$bin\pg_ctl.exe" -D $dir -l "$root\.local\postgres.log" -o "-h 127.0.0.1 -p 55476" -w start
    if ($LASTEXITCODE) { throw "PostgreSQL startup failed. Check .local/postgres.log" }
}
