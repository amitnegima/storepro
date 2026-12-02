[CmdletBinding()]
param(
  [Parameter(Position = 0)]
  [ValidateSet('help', 'reset', 'migrate', 'seed', 'status', 'psql', 'add-user')]
  [string]$Command = 'help',
  [string]$DbHost = 'localhost',
  [int]$Port = 5432,
  [string]$User = 'postgres',
  [string]$Database = 'storepro_dev',
  [string]$Email,
  [string]$Tenant,
  [ValidateSet('owner', 'manager', 'staff')]
  [string]$Role = 'owner',
  [switch]$Force
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$migrations = Join-Path $root 'migrations'
$seedFile = Join-Path $root 'seed.sql'
$stubsFile = Join-Path $PSScriptRoot '00_supabase_stubs.sql'

function Find-Psql {
  $cmd = Get-Command psql -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $found = Get-ChildItem 'C:\Program Files\PostgreSQL\*\bin\psql.exe' -ErrorAction SilentlyContinue |
    Sort-Object { [int]($_.FullName -replace '.*PostgreSQL\\(\d+)\\.*', '$1') } -Descending |
    Select-Object -First 1
  if ($found) { return $found.FullName }
  throw 'psql not found. Install PostgreSQL 15+ or add its bin folder to PATH.'
}

$psql = Find-Psql

$hasPgpass = Test-Path (Join-Path $env:APPDATA 'postgresql\pgpass.conf')
if (-not $env:PGPASSWORD -and -not $hasPgpass -and $Command -ne 'help') {
  $env:PGPASSWORD = Read-Host "Password for $User@$DbHost (input is visible; set `$env:PGPASSWORD to skip this prompt)"
}

function Invoke-Sql {
  param([string]$Db, [string[]]$PsqlArgs, [string]$Stdin)
  $base = @('-h', $DbHost, '-p', $Port, '-U', $User, '-d', $Db, '-v', 'ON_ERROR_STOP=1', '-X', '-q')
  if ($Stdin) {
    $Stdin | & $psql @base @PsqlArgs
  } else {
    & $psql @base @PsqlArgs
  }
  if ($LASTEXITCODE -ne 0) { throw "psql failed (exit $LASTEXITCODE)" }
}

function Invoke-File {
  param([string]$Db, [string]$File)
  Invoke-Sql -Db $Db -PsqlArgs @('-f', $File)
}

function Test-DbExists {
  $out = & $psql -h $DbHost -p $Port -U $User -d postgres -X -At -c "select 1 from pg_database where datname = '$Database'"
  if ($LASTEXITCODE -ne 0) { throw 'Cannot connect to PostgreSQL. Check host, port, user and password.' }
  return ($out -eq '1')
}

function Initialize-Tracking {
  Invoke-Sql -Db $Database -PsqlArgs @('-c', 'create schema if not exists dev; create table if not exists dev.applied_migrations (name text primary key, applied_at timestamptz not null default now());')
}

function Invoke-Migrate {
  Initialize-Tracking
  $applied = & $psql -h $DbHost -p $Port -U $User -d $Database -X -At -c 'select name from dev.applied_migrations'
  $files = Get-ChildItem $migrations -Filter '*.sql' | Sort-Object Name
  $count = 0
  foreach ($f in $files) {
    if ($applied -contains $f.Name) { continue }
    Write-Host "  applying $($f.Name)"
    Invoke-Sql -Db $Database -PsqlArgs @('--single-transaction', '-f', $f.FullName)
    Invoke-Sql -Db $Database -PsqlArgs @('-c', "insert into dev.applied_migrations (name) values ('$($f.Name)')")
    $count++
  }
  Write-Host "Applied $count migration(s)."
}

switch ($Command) {
  'help' {
    @"
Local development database for StorePro (plain PostgreSQL, Supabase auth stubbed).

Usage: .\dev-db.ps1 <command> [options]

  reset      Drop and recreate the database, install stubs, apply all migrations, load seed.sql
  migrate    Apply migrations that have not been applied yet (never re-runs an applied file)
  seed       Load seed.sql (fails on a database that already has the seed rows)
  status     Show applied migrations and table count
  psql       Open an interactive psql session
  add-user   Create an auth user; with -Tenant <slug> also grant -Role (owner|manager|staff)

Options: -DbHost localhost -Port 5432 -User postgres -Database storepro_dev -Force
Password: set `$env:PGPASSWORD beforehand, or you will be prompted.

Examples:
  .\dev-db.ps1 reset
  .\dev-db.ps1 migrate
  .\dev-db.ps1 add-user -Email owner@balaji.test -Tenant shri-balaji-library -Role owner
"@ | Write-Host
  }

  'reset' {
    if ($Database -notmatch '_(dev|test)$' -and -not $Force) {
      throw "Refusing to reset '$Database'. Database names must end in _dev or _test (or pass -Force)."
    }
    if (Test-DbExists) {
      Write-Host "Dropping $Database"
      Invoke-Sql -Db 'postgres' -PsqlArgs @('-c', "drop database `"$Database`" with (force)")
    }
    Write-Host "Creating $Database"
    Invoke-Sql -Db 'postgres' -PsqlArgs @('-c', "create database `"$Database`"")
    Write-Host 'Installing Supabase stubs'
    Invoke-File -Db $Database -File $stubsFile
    Invoke-Migrate
    Write-Host 'Loading seed.sql'
    Invoke-File -Db $Database -File $seedFile
    Write-Host "Done. Connection: postgresql://${User}@${DbHost}:${Port}/${Database}"
  }

  'migrate' {
    if (-not (Test-DbExists)) { throw "Database $Database does not exist. Run: .\dev-db.ps1 reset" }
    Invoke-Migrate
  }

  'seed' {
    Invoke-File -Db $Database -File $seedFile
    Write-Host 'Seed loaded.'
  }

  'status' {
    Initialize-Tracking
    Invoke-Sql -Db $Database -PsqlArgs @('-c', 'select name, applied_at from dev.applied_migrations order by name')
    Invoke-Sql -Db $Database -PsqlArgs @('-c', "select count(*) as public_tables from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'")
  }

  'psql' {
    & $psql -h $DbHost -p $Port -U $User -d $Database
  }

  'add-user' {
    if (-not $Email) { throw 'add-user requires -Email' }
    $sql = @'
insert into auth.users (email) values (:'email') on conflict (email) do nothing;
select id as user_id, email from auth.users where email = :'email';
'@
    Invoke-Sql -Db $Database -PsqlArgs @('-v', "email=$Email") -Stdin $sql
    if ($Tenant) {
      $sql2 = @'
insert into public.tenant_users (tenant_id, user_id, role)
select t.id, u.id, :'role'
from public.tenants t, auth.users u
where t.slug = :'tenant' and u.email = :'email'
on conflict (tenant_id, user_id) do update set role = excluded.role, is_active = true;
select t.slug, tu.role from public.tenant_users tu
join public.tenants t on t.id = tu.tenant_id
join auth.users u on u.id = tu.user_id
where t.slug = :'tenant' and u.email = :'email';
'@
      Invoke-Sql -Db $Database -PsqlArgs @('-v', "email=$Email", '-v', "tenant=$Tenant", '-v', "role=$Role") -Stdin $sql2
    }
  }
}
