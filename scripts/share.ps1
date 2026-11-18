<#
  Share TaxGuard from this laptop with a free public HTTPS link (Cloudflare quick tunnel - no account needed).

  Usage (PowerShell, from the project folder):   .\scripts\share.ps1
           rebuild the website first:            .\scripts\share.ps1 -Build
  If PowerShell blocks scripts, run once:        Set-ExecutionPolicy -Scope CurrentUser RemoteSigned

  The link works while this window stays open and changes every time you start it. Press Ctrl+C to stop.
#>
param([switch]$Build, [int]$Port = 8000)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

# 1. cloudflared
$cf = Get-Command cloudflared -ErrorAction SilentlyContinue
$cfPath = if ($cf) { $cf.Source } else { @("$env:ProgramFiles\cloudflared\cloudflared.exe", "${env:ProgramFiles(x86)}\cloudflared\cloudflared.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1 }
if (-not $cfPath) {
  Write-Host "cloudflared is not installed. Install it with:" -ForegroundColor Yellow
  Write-Host "  winget install --id Cloudflare.cloudflared -e --source winget"
  exit 1
}

# 2. website build
if ($Build -or -not (Test-Path 'web\dist\index.html')) {
  Write-Host 'Building the website...' -ForegroundColor Cyan
  Push-Location web; npm run build; if ($LASTEXITCODE) { Pop-Location; throw 'Website build failed' }; Pop-Location
}

# 3. TaxGuard (website + API + database on this laptop)
$python = if (Test-Path '.venv\Scripts\python.exe') { '.venv\Scripts\python.exe' } else { 'python' }
$env:LL_TRUSTED_HOSTS = 'localhost,127.0.0.1,*.trycloudflare.com'
$logDir = Join-Path $env:TEMP 'taxguard-share'; New-Item -ItemType Directory -Force $logDir | Out-Null
$apiLog = Join-Path $logDir 'api.log'; $tunLog = Join-Path $logDir 'tunnel.log'
Remove-Item $apiLog, "$apiLog.err", $tunLog, "$tunLog.err" -ErrorAction SilentlyContinue

$busy = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
if ($busy) { Write-Host "Port $Port is already in use (TaxGuard may already be running). Close it or use -Port 8001." -ForegroundColor Yellow; exit 1 }

Write-Host "Starting TaxGuard on http://localhost:$Port ..." -ForegroundColor Cyan
$api = Start-Process -FilePath $python -PassThru -WindowStyle Hidden -RedirectStandardOutput $apiLog -RedirectStandardError "$apiLog.err" `
  -ArgumentList '-m', 'uvicorn', 'api.app.main:app', '--host', '127.0.0.1', '--port', "$Port", '--proxy-headers', '--forwarded-allow-ips', '127.0.0.1'
$up = $false
for ($i = 0; $i -lt 60 -and -not $up; $i++) {
  Start-Sleep -Seconds 1
  try { $up = (Invoke-WebRequest "http://127.0.0.1:$Port/api/health" -UseBasicParsing -TimeoutSec 2).StatusCode -eq 200 } catch { }
  if ($api.HasExited) { break }
}
if (-not $up) { Write-Host 'TaxGuard did not start. Last log lines:' -ForegroundColor Red; Get-Content "$apiLog.err" -Tail 20; exit 1 }

# 4. tunnel
Write-Host 'Opening the public tunnel...' -ForegroundColor Cyan
$tun = Start-Process -FilePath $cfPath -PassThru -WindowStyle Hidden -RedirectStandardOutput $tunLog -RedirectStandardError "$tunLog.err" `
  -ArgumentList 'tunnel', '--no-autoupdate', '--url', "http://127.0.0.1:$Port"
$url = $null
for ($i = 0; $i -lt 45 -and -not $url; $i++) {
  Start-Sleep -Seconds 1
  $text = (Get-Content "$tunLog.err", $tunLog -Raw -ErrorAction SilentlyContinue) -join "`n"
  if ($text -match 'https://[a-z0-9-]+\.trycloudflare\.com') { $url = $Matches[0] }
}

try {
  if (-not $url) { Write-Host 'Could not open the tunnel. Last log lines:' -ForegroundColor Red; Get-Content "$tunLog.err" -Tail 20; exit 1 }
  Write-Host ''
  Write-Host '  TaxGuard is live at:' -ForegroundColor Green
  Write-Host "  $url" -ForegroundColor White
  Write-Host ''
  Write-Host '  Officer: auditor1 / demo    Taxpayer: filer / demo (also maluti, senqu, thababosiu)'
  Write-Host '  Keep this window open. Press Ctrl+C to stop.' -ForegroundColor DarkGray
  while (-not $api.HasExited -and -not $tun.HasExited) { Start-Sleep -Seconds 2 }
  Write-Host 'TaxGuard or the tunnel stopped.' -ForegroundColor Yellow
} finally {
  foreach ($p in @($tun, $api)) { if ($p -and -not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } }
  Write-Host 'Stopped.'
}
