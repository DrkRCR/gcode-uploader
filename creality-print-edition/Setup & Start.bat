@echo off
title Infinity Layers — Creality Print Edition Setup
cd /d "%~dp0"

where node >nul 2>&1
if errorlevel 1 (
  echo Node.js is not installed.
  echo Please install Node.js LTS from https://nodejs.org/ and run this script again.
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo [1/3] Installing dependencies...
  if exist "package-lock.json" (
    call npm ci --no-audit --no-fund
  ) else (
    call npm install --no-audit --no-fund
  )
  if errorlevel 1 (
    echo Failed to install dependencies.
    pause
    exit /b 1
  )
)

if not exist "dist\index.html" (
  echo [2/3] Building dashboard...
  call npm run build
  if errorlevel 1 (
    echo Build failed.
    pause
    exit /b 1
  )
)

echo [3/3] Starting Infinity Layers Bridge silently and opening dashboard...
start "" wscript.exe "%~dp0launcher\Start Infinity Layers.vbs"
echo.
echo Done! The dashboard is opening at http://localhost:5174
timeout /t 3 >nul
