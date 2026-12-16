#requires -Version 7.0
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('plan', 'backup', 'verify', 'restore-drill', 'restore', 'prune', 'keygen')]
    [string]$Action,
    [string]$DataDir,
    [string]$ConfigRoot,
    [string]$Destination,
    [string]$BackupDir,
    [string]$Target,
    [string]$Root,
    [string]$StateFile,
    [string]$KeyFile,
    [ValidateRange(1, 365)]
    [int]$Keep = 7,
    [ValidateRange(0, 3650)]
    [int]$MaxAgeDays = 0,
    [switch]$Apply,
    [switch]$Strict,
    [switch]$AsJson
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Write-Failure {
    param([string]$Code, [int]$ExitCode = 2)
    $payload = [ordered]@{
        schema = 'swan-backup-result-v1'
        ok     = $false
        error  = $Code
    }
    [Console]::Out.WriteLine(($payload | ConvertTo-Json -Compress))
    exit $ExitCode
}

switch ($Action) {
    'keygen'        { if (-not $KeyFile) { Write-Failure 'backup_key_file_required' } }
    'plan'          { if (-not $DataDir) { Write-Failure 'data_dir_required' } }
    'backup'        { if (-not $DataDir -or -not $Destination) { Write-Failure 'backup_arguments_required' } }
    'verify'        { if (-not $BackupDir) { Write-Failure 'backup_dir_required' } }
    'restore-drill' { if (-not $BackupDir -or -not $Target) { Write-Failure 'restore_arguments_required' } }
    'restore'       { if (-not $BackupDir -or -not $Target) { Write-Failure 'restore_arguments_required' } }
    'prune'         { if (-not $Root) { Write-Failure 'backup_root_required' } }
}

$node = Get-Command node -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $node) { Write-Failure 'node_unavailable' }
$helper = Join-Path -Path $PSScriptRoot -ChildPath 'backup-center.mjs'
if (-not (Test-Path -LiteralPath $helper -PathType Leaf)) { Write-Failure 'backup_helper_missing' }

$nodeArgs = [System.Collections.Generic.List[string]]::new()
$nodeArgs.Add($helper)
$nodeArgs.Add($Action)
$addValue = {
    param([string]$Flag, [string]$Value)
    if ($Value) {
        $nodeArgs.Add($Flag)
        $nodeArgs.Add($Value)
    }
}
switch ($Action) {
    'plan' {
        & $addValue '--data' $DataDir
        & $addValue '--config-root' $ConfigRoot
        & $addValue '--backup-root' $Root
        & $addValue '--dest' $Destination
    }
    'backup' {
        & $addValue '--data' $DataDir
        & $addValue '--config-root' $ConfigRoot
        & $addValue '--dest' $Destination
        & $addValue '--key-file' $KeyFile
        if ($Strict) { $nodeArgs.Add('--strict') }
    }
    'verify' {
        & $addValue '--dir' $BackupDir
        & $addValue '--key-file' $KeyFile
        if ($Strict) { $nodeArgs.Add('--strict') }
    }
    { $_ -in @('restore', 'restore-drill') } {
        & $addValue '--dir' $BackupDir
        & $addValue '--target' $Target
        & $addValue '--key-file' $KeyFile
        if ($Strict) { $nodeArgs.Add('--strict') }
    }
    'prune' {
        & $addValue '--root' $Root
        & $addValue '--keep' ([string]$Keep)
        if ($MaxAgeDays -gt 0) { & $addValue '--max-age-days' ([string]$MaxAgeDays) }
        & $addValue '--state-file' $StateFile
        & $addValue '--key-file' $KeyFile
        if ($Apply) { $nodeArgs.Add('--apply') }
        if ($Strict) { $nodeArgs.Add('--strict') }
    }
    'keygen' {
        & $addValue '--key-file' $KeyFile
    }
}

try {
    & $node.Source @nodeArgs
    $code = [int]$LASTEXITCODE
} catch {
    Write-Failure 'backup_command_failed' 1
}
exit $code
