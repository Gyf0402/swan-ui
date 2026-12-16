#requires -Version 7.0
[CmdletBinding()]
param(
    [string]$BaseUrl,
    [string]$DataDir,
    [string]$BackupRoot,
    [string]$PreviewDir,
    [string]$StateFile,
    [string]$UpstreamFile,
    [ValidateRange(1, 30)]
    [int]$TimeoutSec = 15,
    [ValidateRange(100, 599)]
    [int]$ExpectedStatus = 200,
    [switch]$FailOnWarn
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Write-Failure {
    param([string]$Code, [int]$ExitCode = 2, [string]$Mode = 'http')
    $payload = [ordered]@{
        schema     = if ($Mode -eq 'http') { 'swan-http-health-v1' } else { 'swan-health-v1' }
        ok         = $false
        status     = 'fail'
        code       = $Code
        checkedAt  = [DateTimeOffset]::UtcNow.ToString('o')
    }
    [Console]::Out.WriteLine(($payload | ConvertTo-Json -Compress))
    exit $ExitCode
}

if ($BaseUrl -and $DataDir) { Write-Failure 'choose_http_or_data_mode' }
if (-not $BaseUrl -and -not $DataDir) { Write-Failure 'base_url_or_data_dir_required' }

if ($BaseUrl) {
    $uri = $null
    if (-not [Uri]::TryCreate($BaseUrl, [UriKind]::Absolute, [ref]$uri) -or
        ($uri.Scheme -ne 'http' -and $uri.Scheme -ne 'https') -or
        $uri.UserInfo -or
        ($uri.Scheme -eq 'http' -and $uri.Host -ne '127.0.0.1' -and $uri.Host -ne 'localhost' -and $uri.Host -ne '::1')) {
        Write-Failure 'probe_url_invalid' 2 'http'
    }
    $target = $uri
    if ($uri.AbsolutePath -in @('', '/') -and -not $uri.Query) {
        $builder = [UriBuilder]::new($uri)
        $builder.Path = '/api/health'
        $target = $builder.Uri
    }
    $handler = $null
    $client = $null
    $request = $null
    $response = $null
    $watch = [Diagnostics.Stopwatch]::StartNew()
    $errorCode = $null
    $statusCode = $null
    try {
        $handler = [System.Net.Http.HttpClientHandler]::new()
        $handler.AllowAutoRedirect = $false
        $handler.UseCookies = $false
        $client = [System.Net.Http.HttpClient]::new($handler)
        $client.Timeout = [TimeSpan]::FromSeconds($TimeoutSec)
        $request = [System.Net.Http.HttpRequestMessage]::new([System.Net.Http.HttpMethod]::Get, $target)
        $request.Headers.UserAgent.ParseAdd('swan-health-check/1')
        $response = $client.SendAsync(
            $request,
            [System.Net.Http.HttpCompletionOption]::ResponseHeadersRead
        ).GetAwaiter().GetResult()
        $statusCode = [int]$response.StatusCode
        if ($statusCode -ne $ExpectedStatus) { $errorCode = 'unexpected_status' }
    } catch [System.Threading.Tasks.TaskCanceledException] {
        $errorCode = 'timeout'
    } catch {
        $errorCode = 'probe_failed'
    } finally {
        $watch.Stop()
        if ($response) { $response.Dispose() }
        if ($request) { $request.Dispose() }
        if ($client) { $client.Dispose() }
        if ($handler) { $handler.Dispose() }
    }
    $ok = $null -ne $statusCode -and $statusCode -eq $ExpectedStatus -and -not $errorCode
    $payload = [ordered]@{
        schema         = 'swan-http-health-v1'
        ok             = $ok
        status         = if ($ok) { 'pass' } else { 'fail' }
        mode           = 'http'
        probe          = 'readiness-endpoint'
        statusCode     = $statusCode
        expectedStatus = $ExpectedStatus
        latencyMs      = [Math]::Round($watch.Elapsed.TotalMilliseconds, 2)
        checkedAt      = [DateTimeOffset]::UtcNow.ToString('o')
    }
    if ($errorCode) { $payload.error = $errorCode }
    [Console]::Out.WriteLine(($payload | ConvertTo-Json -Compress))
    if ($ok) { exit 0 }
    exit 1
}

$node = Get-Command node -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $node) { Write-Failure 'node_unavailable' 2 'data' }
$helper = Join-Path -Path (Split-Path -Parent $PSScriptRoot) -ChildPath 'prototype/src/health-center.mjs'
if (-not (Test-Path -LiteralPath $helper -PathType Leaf)) { Write-Failure 'health_helper_missing' 2 'data' }
$nodeArgs = [System.Collections.Generic.List[string]]::new()
$nodeArgs.Add($helper)
$nodeArgs.Add('--data')
$nodeArgs.Add($DataDir)
$nodeArgs.Add('--timeout-ms')
$nodeArgs.Add([string]($TimeoutSec * 1000))
foreach ($pair in @(
    @('--backup-root', $BackupRoot),
    @('--preview-dir', $PreviewDir),
    @('--state-file', $StateFile),
    @('--upstream-file', $UpstreamFile)
)) {
    if ($pair[1]) {
        $nodeArgs.Add($pair[0])
        $nodeArgs.Add($pair[1])
    }
}
if ($FailOnWarn) { $nodeArgs.Add('--fail-on-warn') }
try {
    & $node.Source @nodeArgs
    $code = [int]$LASTEXITCODE
} catch {
    Write-Failure 'health_command_failed' 1 'data'
}
exit $code
