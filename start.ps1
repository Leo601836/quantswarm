# QuantSwarm Launcher
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Write-Host ""
Write-Host "  ========================================" -ForegroundColor Cyan
Write-Host "    QuantSwarm" -ForegroundColor Cyan
Write-Host "  ========================================" -ForegroundColor Cyan
Write-Host ""

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
if (-not $scriptDir) { $scriptDir = Get-Location }
Set-Location $scriptDir
Write-Host "[Dir] $scriptDir" -ForegroundColor Gray
Write-Host ""

$nodeCmd = $null
foreach ($cmd in @("node")) {
    try {
        $result = Get-Command $cmd -ErrorAction SilentlyContinue
        if ($result) {
            $nodeCmd = $cmd
            break
        }
    } catch {}
}

if (-not $nodeCmd) {
    Write-Host "[ERROR] Node.js not found!" -ForegroundColor Red
    Write-Host "Install: https://nodejs.org/" -ForegroundColor Yellow
    Write-Host ""
    Read-Host "Press Enter to exit"
    exit 1
}

Write-Host "[OK] Node.js: $nodeCmd" -ForegroundColor Green
& $nodeCmd --version
Write-Host ""

$port = 8080
try {
    $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $port)
    $listener.Start()
    $listener.Stop()
} catch {
    Write-Host "[INFO] Port 8080 busy, using 8081" -ForegroundColor Yellow
    $port = 8081
}

Write-Host "[OK] Starting server on port $port ..." -ForegroundColor Green
Write-Host "[URL] http://localhost:${port}/quantswarm_demo.html" -ForegroundColor Green
Write-Host ""

Start-Process "http://localhost:${port}/quantswarm_demo.html"

try {
    & $nodeCmd (Join-Path $scriptDir "server.js") $port
} catch {
    Write-Host "[ERROR] $_" -ForegroundColor Red
}

Write-Host ""
Read-Host "Press Enter to exit"