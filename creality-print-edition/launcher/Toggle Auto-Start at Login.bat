@echo off
title Toggle Infinity Layers Auto-Start
powershell -NoProfile -ExecutionPolicy Bypass -Command "$startup = [Environment]::GetFolderPath('Startup'); $lnk = Join-Path $startup 'Infinity Layers Bridge.lnk'; if (Test-Path $lnk) { Remove-Item $lnk -Force; Write-Host 'Auto-start DISABLED (removed from Windows Startup).' -ForegroundColor Yellow } else { $ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut($lnk); $s.TargetPath = 'wscript.exe'; $s.Arguments = '\"%~dp0Start Infinity Layers.vbs\" --no-browser'; $s.WorkingDirectory = '%~dp0..'; $ico = '%~dp0app.ico'; if (Test-Path $ico) { $s.IconLocation = $ico }; $s.Description = 'Starts Infinity Layers Creality Print Bridge silently at login'; $s.Save(); Write-Host 'Auto-start ENABLED! Bridge will start silently when you sign into Windows.' -ForegroundColor Green }"
echo.
pause
