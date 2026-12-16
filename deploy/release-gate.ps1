#requires -Version 7.0
[CmdletBinding()]
param(
    [string]$PublicOrigin = $env:SWAN_PUBLIC_ORIGIN,
    [string]$ConfigRoot = (Split-Path -Parent $PSScriptRoot),
    [string]$BackupDir,
    [string]$BackupKeyFile,
    [string]$CaddyBinary,
    [string]$LogRoot,
    [switch]$DryRun,
    [switch]$Strict
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$started = [DateTimeOffset]::UtcNow

function Write-GateFailure {
    param([string]$Code, [int]$ExitCode = 2)
    $payload = [ordered]@{
        schema    = 'swan-release-gate-v1'
        ok        = $false
        status    = 'fail'
        startedAt = $started.ToString('o')
        finishedAt = [DateTimeOffset]::UtcNow.ToString('o')
        code      = $Code
        steps     = @()
    }
    [Console]::Out.WriteLine(($payload | ConvertTo-Json -Depth 8))
    exit $ExitCode
}

function Resolve-Executable {
    param([string[]]$Names)
    foreach ($name in $Names) {
        $command = Get-Command $name -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($command) { return $command.Source }
    }
    return $null
}

function Test-PublicOrigin {
    param([string]$Value)
    if ([string]::IsNullOrWhiteSpace($Value) -or $Value -ne $Value.Trim() -or $Value.EndsWith('/')) { return $null }
    $uri = $null
    if (-not [Uri]::TryCreate($Value, [UriKind]::Absolute, [ref]$uri)) { return $null }
    if ($uri.Scheme -ne 'https' -or $uri.UserInfo -or $uri.Query -or $uri.Fragment -or $uri.IsDefaultPort -eq $false) { return $null }
    if ($Value -match '^https://(?:\[[^\]]+\]|[^/:]+):\d+$') { return $null }
    if ($uri.AbsolutePath -notin @('', '/')) { return $null }
    if ($uri.GetLeftPart([UriPartial]::Authority) -ne $Value) { return $null }
    $hostName = $uri.Host.ToLowerInvariant()
    if ($hostName -eq 'localhost' -or $hostName.EndsWith('.localhost') -or $hostName.EndsWith('.local') -or -not $hostName.Contains('.')) { return $null }
    $address = $null
    if ([System.Net.IPAddress]::TryParse($hostName, [ref]$address)) {
        if ($address.IsIPv6LinkLocal -or $address.IsIPv6SiteLocal -or $address.AddressFamily -eq [System.Net.Sockets.AddressFamily]::InterNetworkV6) {
            if ($address.IsIPv6LinkLocal -or $address.IsIPv6SiteLocal -or $address.Equals([System.Net.IPAddress]::IPv6Loopback) -or $address.Equals([System.Net.IPAddress]::IPv6None)) { return $null }
        }
        if ($address.AddressFamily -eq [System.Net.Sockets.AddressFamily]::InterNetwork) {
            $bytes = $address.GetAddressBytes()
            if ($bytes[0] -eq 0 -or $bytes[0] -eq 10 -or $bytes[0] -eq 127 -or
                ($bytes[0] -eq 100 -and $bytes[1] -ge 64 -and $bytes[1] -le 127) -or
                ($bytes[0] -eq 169 -and $bytes[1] -eq 254) -or
                ($bytes[0] -eq 172 -and $bytes[1] -ge 16 -and $bytes[1] -le 31) -or
                ($bytes[0] -eq 192 -and $bytes[1] -eq 168)) { return $null }
        }
    }
    return [pscustomobject]@{ Value = $Value; Host = $hostName }
}

function Invoke-GateStep {
    param(
        [string]$Id,
        [string]$Executable,
        [string[]]$Arguments,
        [string]$WorkingDirectory,
        [hashtable]$Environment = @{},
        [string]$LogDirectory,
        [switch]$ParseJsonSummary,
        [switch]$KeepBackupKeyEnvironment,
        [switch]$AllowFailure
    )
    $stepStart = [DateTimeOffset]::UtcNow
    $stopwatch = [Diagnostics.Stopwatch]::StartNew()
    $saved = @{}
    $effectiveEnvironment = @{}
    if (-not $KeepBackupKeyEnvironment) {
        $effectiveEnvironment['SWAN_BACKUP_HMAC_KEY'] = ''
        $effectiveEnvironment['SWAN_BACKUP_HMAC_KEY_FILE'] = ''
    }
    foreach ($key in $Environment.Keys) { $effectiveEnvironment[$key] = $Environment[$key] }
    foreach ($key in $effectiveEnvironment.Keys) {
        $saved[$key] = [Environment]::GetEnvironmentVariable($key, 'Process')
        [Environment]::SetEnvironmentVariable($key, [string]$effectiveEnvironment[$key], 'Process')
    }
    $logPath = $null
    $exitCode = 1
    $exception = $false
    try {
        if ($LogDirectory) {
            $logPath = Join-Path $LogDirectory ($Id + '.log')
            Push-Location -LiteralPath $WorkingDirectory
            try {
                & $Executable @Arguments *> $logPath
                $exitCode = [int]$LASTEXITCODE
            } finally {
                Pop-Location
            }
        } else {
            Push-Location -LiteralPath $WorkingDirectory
            try {
                & $Executable @Arguments *> $null
                $exitCode = [int]$LASTEXITCODE
            } finally {
                Pop-Location
            }
        }
    } catch {
        $exception = $true
        $exitCode = 1
    } finally {
        foreach ($key in $saved.Keys) {
            [Environment]::SetEnvironmentVariable($key, $saved[$key], 'Process')
        }
        $stopwatch.Stop()
    }
    $passed = (-not $exception) -and $exitCode -eq 0
    $result = [ordered]@{
        id        = $Id
        status    = if ($passed) { 'pass' } elseif ($AllowFailure) { 'warn' } else { 'fail' }
        exitCode  = $exitCode
        startedAt = $stepStart.ToString('o')
        durationMs = [Math]::Round($stopwatch.Elapsed.TotalMilliseconds, 2)
    }
    if ($logPath -and (Test-Path -LiteralPath $logPath)) {
        $result.log = [System.IO.Path]::GetRelativePath($script:rootPath, $logPath).Replace('\', '/')
    }
    if ($ParseJsonSummary -and $passed -and $logPath -and (Test-Path -LiteralPath $logPath)) {
        try {
            $document = Get-Content -LiteralPath $logPath -Raw -Encoding UTF8 | ConvertFrom-Json -Depth 20
            $result.summary = [ordered]@{
                valid             = [bool]$document.valid
                compatibilityOnly = [bool]$document.compatibilityOnly
                warning           = if ($document.warning) { [string]$document.warning } else { $null }
                signatureMode     = if ($document.signature.mode) { [string]$document.signature.mode } else { $null }
                signatureKeyId    = if ($document.signature.keyId) { [string]$document.signature.keyId } else { $null }
            }
        } catch {
            $result.summaryError = 'invalid_json'
        }
    }
    return $result
}

function Invoke-PlannedStep {
    param([string]$Id, [string]$Description)
    return [ordered]@{
        id          = $Id
        status      = 'planned'
        description = $Description
    }
}

$rootPath = [System.IO.Path]::GetFullPath($ConfigRoot)
$script:rootPath = $rootPath
if (-not (Test-Path -LiteralPath $rootPath -PathType Container)) { Write-GateFailure 'config_root_missing' 2 }
if ($BackupDir) { $BackupDir = [System.IO.Path]::GetFullPath($BackupDir) }
if ($BackupKeyFile) { $BackupKeyFile = [System.IO.Path]::GetFullPath($BackupKeyFile) }
if ($LogRoot) { $LogRoot = [System.IO.Path]::GetFullPath($LogRoot) }
$parsedOrigin = Test-PublicOrigin $PublicOrigin
if (-not $parsedOrigin) { Write-GateFailure 'public_origin_invalid' 2 }

$steps = [System.Collections.Generic.List[object]]::new()
$warnings = [System.Collections.Generic.List[object]]::new()
$manual = [System.Collections.Generic.List[object]]::new()
$effectiveKeyFile = $null
$backupKeySource = 'none'
if ($BackupKeyFile) {
    $effectiveKeyFile = $BackupKeyFile
    $backupKeySource = 'cli'
} elseif ($env:SWAN_BACKUP_HMAC_KEY_FILE) {
    $effectiveKeyFile = [System.IO.Path]::GetFullPath($env:SWAN_BACKUP_HMAC_KEY_FILE, $rootPath)
    $backupKeySource = 'file_environment'
} elseif ($env:SWAN_BACKUP_HMAC_KEY) {
    $backupKeySource = 'environment'
}
if ($effectiveKeyFile -and -not (Test-Path -LiteralPath $effectiveKeyFile -PathType Leaf)) {
    Write-GateFailure 'backup_key_file_missing' 2
}
if ($backupKeySource -eq 'none') {
    $steps.Add([ordered]@{ id = 'backup-signing'; status = 'warn'; code = 'backup_signing_key_missing'; mode = 'compatibility_only' })
    $warnings.Add(@{ id = 'backup-signing'; code = 'backup_signing_key_missing' })
} else {
    $steps.Add([ordered]@{ id = 'backup-signing'; status = 'pass'; code = 'backup_signing_key_configured'; source = $backupKeySource })
}
$requiredFiles = @(
    'Dockerfile',
    '.dockerignore',
    'compose.yaml',
    'deploy/Caddyfile',
    'deploy/Caddyfile.maintenance',
    'deploy/README.md',
    'deploy/上线运行手册.md',
    'deploy/backup-center.mjs',
    'deploy/backup-restore.ps1',
    'deploy/health-check.ps1',
    'deploy/release-gate.ps1',
    'deploy/release-gate-checks.py',
    'deploy/pack.py',
    'deploy/.env.example',
    'prototype/package.json',
    'prototype/package-lock.json',
    'prototype/src/launch-check.mjs',
    'prototype/src/health-center.mjs',
    'prototype/src/backup-signing.mjs',
    'prototype/tests/launch-center.test.mjs',
    'liquid-glass/package.json',
    'liquid-glass/pnpm-lock.yaml',
    'liquid-glass/scripts/file-build.mjs',
    'liquid-glass/scripts/verify-static-build.mjs'
)
$missing = @($requiredFiles | Where-Object { -not (Test-Path -LiteralPath (Join-Path $rootPath $_) -PathType Leaf) })
if ($missing.Count -gt 0) {
    $payload = [ordered]@{
        schema    = 'swan-release-gate-v1'
        ok        = $false
        status    = 'fail'
        startedAt = $started.ToString('o')
        finishedAt = [DateTimeOffset]::UtcNow.ToString('o')
        code      = 'required_files_missing'
        missing   = $missing
        steps     = @()
    }
    [Console]::Out.WriteLine(($payload | ConvertTo-Json -Depth 8))
    exit 1
}

$node = Resolve-Executable @('node.exe', 'node')
$python = Resolve-Executable @('python.exe', 'python', 'python3')
$pnpm = Resolve-Executable @('pnpm.cmd', 'pnpm')
$npm = Resolve-Executable @('npm.cmd', 'npm')
$docker = Resolve-Executable @('docker.exe', 'docker')
$caddy = $null
if ($CaddyBinary) {
    if (-not (Test-Path -LiteralPath $CaddyBinary -PathType Leaf)) { Write-GateFailure 'caddy_binary_missing' 2 }
    $caddy = [System.IO.Path]::GetFullPath($CaddyBinary)
} else {
    $caddy = Resolve-Executable @('caddy.exe', 'caddy')
    if (-not $caddy) {
        $local = Join-Path $rootPath 'prototype/.tmp/caddy-check/caddy.exe'
        if (Test-Path -LiteralPath $local -PathType Leaf) { $caddy = $local }
    }
}
$missingTools = @()
if (-not $node) { $missingTools += 'node' }
if (-not $python) { $missingTools += 'python' }
if (-not $pnpm) { $missingTools += 'pnpm' }
if (-not $npm) { $missingTools += 'npm' }
if ($missingTools.Count -gt 0) {
    $payload = [ordered]@{
        schema    = 'swan-release-gate-v1'
        ok        = $false
        status    = 'fail'
        startedAt = $started.ToString('o')
        finishedAt = [DateTimeOffset]::UtcNow.ToString('o')
        code      = 'required_tools_missing'
        missingTools = $missingTools
        steps     = @()
    }
    [Console]::Out.WriteLine(($payload | ConvertTo-Json -Depth 8))
    exit 1
}

$logDirectory = $null
if (-not $DryRun) {
    $baseLog = if ($LogRoot) { $LogRoot } else { Join-Path $rootPath 'prototype/.tmp' }
    $logDirectory = Join-Path $baseLog ('release-gate-' + $started.ToString('yyyyMMddTHHmmssZ'))
    New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
}

$failed = $false
function Add-StepResult {
    param($Result)
    $steps.Add($Result)
    if ($Result.status -eq 'fail') { $script:failed = $true }
    if ($Result.status -in @('warn', 'skip')) { $warnings.Add(@{ id = $Result.id; code = $Result.code }) }
}

$composeText = Get-Content -LiteralPath (Join-Path $rootPath 'compose.yaml') -Raw -Encoding UTF8
$caddyText = Get-Content -LiteralPath (Join-Path $rootPath 'deploy/Caddyfile') -Raw -Encoding UTF8
$maintenanceText = Get-Content -LiteralPath (Join-Path $rootPath 'deploy/Caddyfile.maintenance') -Raw -Encoding UTF8
$ignoreText = Get-Content -LiteralPath (Join-Path $rootPath '.dockerignore') -Raw -Encoding UTF8
$configProblems = @()
if ($composeText -notmatch '/app/prototype/\.data') { $configProblems += 'compose_data_volume' }
if ($composeText -notmatch 'SWAN_PUBLIC_ORIGIN') { $configProblems += 'compose_public_origin' }
if ($composeText -notmatch 'SWAN_TRUST_CADDY') { $configProblems += 'compose_trusted_proxy' }
if ($composeText -notmatch '/api/health') { $configProblems += 'compose_healthcheck' }
if ($composeText -notmatch 'TZ:') { $configProblems += 'compose_timezone' }
if ($caddyText -notmatch 'max_size') { $configProblems += 'caddy_upload_limit' }
if ($caddyText -notmatch 'X-Swan-Client-IP') { $configProblems += 'caddy_client_ip' }
if ($caddyText -notmatch 'Strict-Transport-Security') { $configProblems += 'caddy_hsts' }
if ($maintenanceText -notmatch '503' -or $maintenanceText -notmatch '/api/health') { $configProblems += 'maintenance_page' }
if ($maintenanceText -notmatch 'Strict-Transport-Security') { $configProblems += 'maintenance_hsts' }
if ($ignoreText -notmatch '\*\*/\.data' -or $ignoreText -notmatch '\*\*/.*\.db') { $configProblems += 'dockerignore_private_data' }
if ($configProblems.Count -eq 0) {
    $steps.Add([ordered]@{ id = 'preflight'; status = 'pass'; code = 'configuration_ok' })
} else {
    $steps.Add([ordered]@{ id = 'preflight'; status = 'fail'; code = 'configuration_gap'; problems = $configProblems })
    $failed = $true
}

if (-not $failed) {
    if ($caddy) {
        foreach ($variant in @(
            @{ id = 'caddy-main'; file = 'deploy/Caddyfile' },
            @{ id = 'caddy-maintenance'; file = 'deploy/Caddyfile.maintenance' }
        )) {
            $result = Invoke-GateStep -Id $variant.id -Executable $caddy `
                -Arguments @('validate', '--config', (Join-Path $rootPath $variant.file), '--adapter', 'caddyfile') `
                -WorkingDirectory $rootPath `
                -Environment @{ SWAN_DOMAIN = $parsedOrigin.Host; SWAN_UPLOAD_LIMIT = '4MiB' } `
                -LogDirectory $logDirectory
            Add-StepResult $result
            if ($result.status -eq 'fail') { break }
        }
    } else {
        $warnings.Add(@{ id = 'caddy-main'; code = 'caddy_unavailable' })
        $steps.Add([ordered]@{ id = 'caddy-main'; status = 'skip'; code = 'caddy_unavailable'; strictGateFails = $true })
    }
}

if (-not $failed) {
    if ($docker) {
        $result = Invoke-GateStep -Id 'compose-config' -Executable $docker `
            -Arguments @('compose', '-f', (Join-Path $rootPath 'compose.yaml'), 'config', '--quiet') `
            -WorkingDirectory $rootPath -Environment @{ SWAN_DOMAIN = $parsedOrigin.Host } `
            -LogDirectory $logDirectory
        Add-StepResult $result
    } else {
        $warnings.Add(@{ id = 'compose-config'; code = 'docker_unavailable' })
        $steps.Add([ordered]@{ id = 'compose-config'; status = 'skip'; code = 'docker_unavailable'; strictGateFails = $true })
    }
}

# Pass the same quoted pattern to Node in both modes. Node 24 expands it itself,
# including newly added files and file names containing spaces.
$frontendTestArguments = @('--test', 'tests/*.test.mjs')
$frontendTestDescription = 'node {0} "{1}"' -f $frontendTestArguments[0], $frontendTestArguments[1]
if ($DryRun -and -not $failed) {
    $steps.Add((Invoke-PlannedStep 'frontend-build' 'pnpm build with SWAN_PUBLIC_ORIGIN'))
    $steps.Add((Invoke-PlannedStep 'typecheck' 'pnpm exec tsc --noEmit --pretty false'))
    $steps.Add((Invoke-PlannedStep 'file-build' 'node scripts/file-build.mjs'))
    $steps.Add((Invoke-PlannedStep 'prototype-tests' 'npm test'))
    $steps.Add((Invoke-PlannedStep 'frontend-tests' $frontendTestDescription))
    $steps.Add((Invoke-PlannedStep 'static-origin' 'verify robots, sitemap and production origin'))
    $steps.Add((Invoke-PlannedStep 'release-archive' 'python deploy/pack.py'))
    $steps.Add((Invoke-PlannedStep 'archive-audit' 'verify checksum, required files, private data and secrets'))
    $steps.Add((Invoke-PlannedStep 'launch-check' 'run prototype/src/launch-check.mjs with throwaway databases'))
    $steps.Add((Invoke-PlannedStep 'backup' 'verify a signed backup with -BackupDir and -BackupKeyFile before production cutover'))
} elseif (-not $failed) {
    $originEnvironment = @{ SWAN_PUBLIC_ORIGIN = $parsedOrigin.Value }
    $liquid = Join-Path $rootPath 'liquid-glass'
    $prototype = Join-Path $rootPath 'prototype'
    $commands = @(
        # Vite generates src/routeTree.gen.ts on the first build.
        @{ id = 'frontend-build'; exe = $pnpm; args = @('build'); cwd = $liquid; env = $originEnvironment },
        @{ id = 'typecheck'; exe = $pnpm; args = @('exec', 'tsc', '--noEmit', '--pretty', 'false'); cwd = $liquid; env = $originEnvironment },
        @{ id = 'file-build'; exe = $node; args = @('scripts/file-build.mjs'); cwd = $liquid; env = $originEnvironment },
        @{ id = 'prototype-tests'; exe = $npm; args = @('test'); cwd = $prototype; env = @{} },
        @{ id = 'frontend-tests'; exe = $node; args = $frontendTestArguments; cwd = $liquid; env = @{} },
        @{ id = 'static-origin'; exe = $python; args = @((Join-Path $rootPath 'deploy/release-gate-checks.py'), 'static', '--dir', (Join-Path $liquid '.output/public'), '--origin', $parsedOrigin.Value); cwd = $rootPath; env = @{} },
        @{ id = 'release-archive'; exe = $python; args = @((Join-Path $rootPath 'deploy/pack.py')); cwd = $rootPath; env = @{} }
    )
    foreach ($command in $commands) {
        $result = Invoke-GateStep -Id $command.id -Executable $command.exe -Arguments $command.args `
            -WorkingDirectory $command.cwd -Environment $command.env -LogDirectory $logDirectory
        Add-StepResult $result
        if ($result.status -eq 'fail') { break }
    }
    if (-not $failed) {
        $archiveRequired = @(
            'Dockerfile', 'compose.yaml', 'deploy/.env.example', 'deploy/Caddyfile',
            'deploy/Caddyfile.maintenance', 'deploy/README.md', 'deploy/上线运行手册.md',
            'deploy/backup-center.mjs', 'deploy/backup-restore.ps1', 'deploy/health-check.ps1',
            'deploy/release-gate.ps1', 'deploy/release-gate-checks.py',
            'prototype/src/health-center.mjs', 'prototype/src/launch-check.mjs',
            'prototype/src/backup-signing.mjs', 'prototype/src/paired-backup.mjs',
            'prototype/src/service-status.mjs',
            'prototype/tests/launch-center.test.mjs'
        )
        $archiveArgs = @(
            (Join-Path $rootPath 'deploy/release-gate-checks.py'), 'archive',
            '--zip', (Join-Path $rootPath 'swan-ui-deploy.zip'),
            '--checksum', (Join-Path $rootPath 'swan-ui-deploy.zip.sha256'),
            '--origin', $parsedOrigin.Value,
            '--required'
        ) + $archiveRequired
        $result = Invoke-GateStep -Id 'archive-audit' -Executable $python -Arguments $archiveArgs `
            -WorkingDirectory $rootPath -LogDirectory $logDirectory
        Add-StepResult $result
    }
    if (-not $failed) {
        $launchEnv = @{ SWAN_PUBLIC_ORIGIN = $parsedOrigin.Value; NODE_ENV = 'production' }
        $result = Invoke-GateStep -Id 'launch-check' -Executable $node `
            -Arguments @((Join-Path $rootPath 'prototype/src/launch-check.mjs')) `
            -WorkingDirectory $rootPath -Environment $launchEnv -LogDirectory $logDirectory
        Add-StepResult $result
    }
    if (-not $failed -and $BackupDir) {
        $backupArgs = @((Join-Path $rootPath 'deploy/backup-center.mjs'), 'verify', '--dir', $BackupDir)
        if ($BackupKeyFile) { $backupArgs += @('--key-file', $BackupKeyFile) }
        if ($Strict) { $backupArgs += '--strict' }
        $result = Invoke-GateStep -Id 'backup-verify' -Executable $node `
            -Arguments $backupArgs -WorkingDirectory $rootPath -LogDirectory $logDirectory -ParseJsonSummary -KeepBackupKeyEnvironment
        if ($result.status -eq 'pass' -and $result.Contains('summary') -and $result.summary -and $result.summary.compatibilityOnly) {
            $warningCode = if ($result.summary.warning) { $result.summary.warning } else { 'backup_compatibility_only' }
            if (-not ($warnings | Where-Object { $_.id -eq 'backup-verify' })) {
                $warnings.Add(@{ id = 'backup-verify'; code = $warningCode })
            }
        }
        Add-StepResult $result
    } elseif (-not $failed) {
        $steps.Add([ordered]@{ id = 'backup-verify'; status = 'manual'; code = 'backup_before_cutover' })
        $manual.Add(@{
            code = 'backup_before_cutover'
            runbook = 'deploy/上线运行手册.md'
            action = 'Create and strictly verify a signed full backup with an out-of-band key before changing production data paths.'
        })
    }
}

$failed = $steps | Where-Object { $_.status -eq 'fail' } | Select-Object -First 1
$strictViolation = $Strict -and ($warnings.Count -gt 0 -or @($steps | Where-Object { $_.status -in @('warn', 'manual') }).Count -gt 0)
$ok = (-not $failed) -and (-not $strictViolation)
$status = if (-not $ok) { 'fail' } elseif ($warnings.Count -gt 0 -or @($steps | Where-Object { $_.status -eq 'manual' }).Count -gt 0) { 'warn' } else { 'pass' }
$payload = [ordered]@{
    schema         = 'swan-release-gate-v1'
    ok             = $ok
    status         = $status
    dryRun         = [bool]$DryRun
    strict         = [bool]$Strict
    startedAt      = $started.ToString('o')
    finishedAt     = [DateTimeOffset]::UtcNow.ToString('o')
    durationMs     = [Math]::Round(([DateTimeOffset]::UtcNow - $started).TotalMilliseconds, 2)
    publicOrigin   = $parsedOrigin.Value
    environment    = [ordered]@{
        docker = if ($docker) { 'available' } else { 'unavailable' }
        caddy  = if ($caddy) { 'available' } else { 'unavailable' }
        backupSigning = if ($backupKeySource -eq 'none') { 'compatibility_only' } else { 'configured' }
        backupKeySource = $backupKeySource
    }
    logDirectory   = if ($logDirectory) { [System.IO.Path]::GetRelativePath($rootPath, $logDirectory).Replace('\', '/') } else { $null }
    warnings       = $warnings
    manualActions  = $manual
    steps          = $steps
    strictViolation = [bool]$strictViolation
}
if (-not $ok) { $payload.error = if ($strictViolation) { 'strict_gate_failed' } else { 'release_gate_failed' } }
[Console]::Out.WriteLine(($payload | ConvertTo-Json -Depth 10))
if ($ok) { exit 0 }
exit 1
