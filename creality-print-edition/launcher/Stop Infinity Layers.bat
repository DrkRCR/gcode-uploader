@echo off
title Stop Infinity Layers (Creality Print Edition)
echo Stopping Infinity Layers bridge server...
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -like '*creality-print-edition*start.js*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force; Write-Host ('Stopped PID ' + $_.ProcessId) }"
echo Done.
timeout /t 2 >nul
