@echo off
title Install Ender-3 V3 SE (Infinity Layers LAN) Presets
echo Installing Creality Print 6.x Ender-3 V3 SE LAN presets...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$src = Join-Path '%~dp0' '';" ^
  "$dstBase = Join-Path $env:APPDATA 'Creality\Creality Print\6.0\user\default';" ^
  "if (-not (Test-Path $dstBase)) { New-Item -ItemType Directory -Force -Path $dstBase | Out-Null };" ^
  "foreach ($kind in @('machine','process')) {" ^
  "  $from = Join-Path $src $kind;" ^
  "  $to = Join-Path $dstBase $kind;" ^
  "  if (Test-Path $from) {" ^
  "    New-Item -ItemType Directory -Force -Path $to | Out-Null;" ^
  "    Copy-Item -Force (Join-Path $from '*') $to;" ^
  "    Write-Host ('Installed ' + $kind + ' presets into ' + $to) -ForegroundColor Green;" ^
  "  }" ^
  "}"
echo.
echo Done! Restart Creality Print 6.x and select:
echo   Printer: Creality Ender-3 V3 SE (Infinity Layers LAN)
echo   Process: 0.12mm / 0.16mm / 0.20mm V3 SE (KE LAN)
echo.
pause
