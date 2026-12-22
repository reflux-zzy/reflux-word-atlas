param([switch]$Stop, [switch]$NoOpen)

$ErrorActionPreference = 'Stop'
$projectRoot = $PSScriptRoot
$url = 'http://127.0.0.1:5188/'
$stateDir = Join-Path $projectRoot '.local/deploy'
$stateFile = Join-Path $stateDir 'server.json'
New-Item -ItemType Directory -Force -Path $stateDir | Out-Null

function Get-OwnedServer {
    if (-not (Test-Path -LiteralPath $stateFile)) { return $null }
    $saved = Get-Content -LiteralPath $stateFile -Raw | ConvertFrom-Json
    $serverProcess = Get-Process -Id $saved.ProcessId -ErrorAction SilentlyContinue
    if ($serverProcess -and
        $serverProcess.StartTime.ToUniversalTime().Ticks.ToString() -eq $saved.StartTicks -and
        $serverProcess.Path -eq $saved.NodePath) {
        return $serverProcess
    }
    return $null
}

$running = Get-OwnedServer
if ($Stop) {
    if ($running) {
        Stop-Process -Id $running.Id
        Write-Host 'Word Atlas stopped.'
    } else {
        Write-Host 'Word Atlas is not running.'
    }
    if (Test-Path -LiteralPath $stateFile) { Remove-Item -LiteralPath $stateFile }
    exit 0
}

$voiceLauncher = Join-Path $projectRoot '../Kokoro/start.ps1'
if (Test-Path -LiteralPath $voiceLauncher) {
    try { & $voiceLauncher } catch { Write-Warning "Kokoro unavailable." }
}

if (-not $running) {
    $ghFile = Join-Path $stateDir 'gh-path.txt'
    if (-not $env:ATLAS_GH_PATH -and (Test-Path -LiteralPath $ghFile -PathType Leaf)) {
        $ghPath = ([string](Get-Content -LiteralPath $ghFile -Raw -Encoding UTF8)).Trim()
        if ($ghPath -match '^[A-Za-z]:[\\/].*[\\/]gh\.exe$' -and (Test-Path -LiteralPath $ghPath -PathType Leaf)) {
            $env:ATLAS_GH_PATH = $ghPath
        } else {
            Write-Warning 'Invalid GitHub CLI path. Check .local/deploy/gh-path.txt.'
        }
    }
    if (-not (Test-Path -LiteralPath (Join-Path $projectRoot 'dist/index.html'))) {
        throw 'The app has not been built. Build the project before starting it.'
    }
    $nodeCommand = Get-Command node.exe -ErrorAction SilentlyContinue
    $nodePath = if ($nodeCommand) { $nodeCommand.Source } else {
        Join-Path $env:USERPROFILE '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node.exe'
    }
    if (-not (Test-Path -LiteralPath $nodePath)) { throw 'Node.js was not found.' }
    $vitePath = Join-Path $projectRoot 'node_modules/vite/bin/vite.js'
    if (-not (Test-Path -LiteralPath $vitePath)) { throw 'Vite is not installed.' }
    $running = Start-Process -FilePath $nodePath -ArgumentList @(
        ('"' + $vitePath + '"'), 'preview', '--configLoader', 'runner', '--host', '127.0.0.1', '--port', '5188', '--strictPort'
    ) -WorkingDirectory $projectRoot -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput (Join-Path $stateDir 'server.log') `
        -RedirectStandardError (Join-Path $stateDir 'server-error.log')
    @{
        ProcessId = $running.Id
        StartTicks = $running.StartTime.ToUniversalTime().Ticks.ToString()
        NodePath = $nodePath
        Url = $url
    } | ConvertTo-Json | Set-Content -LiteralPath $stateFile -Encoding UTF8
}

$ready = $false
for ($attempt = 0; $attempt -lt 40; $attempt++) {
    $running.Refresh()
    if ($running.HasExited) { break }
    try {
        $response = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2
        if ($response.StatusCode -eq 200) { $ready = $true; break }
    } catch { }
    Start-Sleep -Milliseconds 250
}
if (-not $ready) {
    $running.Refresh()
    if (-not $running.HasExited) { Stop-Process -Id $running.Id }
    if (Test-Path -LiteralPath $stateFile) { Remove-Item -LiteralPath $stateFile }
    throw ('Server failed to start. See ' + (Join-Path $stateDir 'server-error.log'))
}
Write-Host ('Word Atlas is ready: ' + $url)
if (-not $NoOpen) { Start-Process -FilePath $url }
