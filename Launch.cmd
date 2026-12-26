@echo off
setlocal
cd /d "%~dp0"
title KUBO Sky Run
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 24.15 or newer from nodejs.org
  pause
  exit /b 1
)
if not exist "node_modules\esbuild\bin\esbuild" (
  call npm ci --no-audit --no-fund
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
echo KUBO Sky Run
echo Open the address printed below in your browser. Ctrl+C stops the game server.
call npm run production
if errorlevel 1 pause
