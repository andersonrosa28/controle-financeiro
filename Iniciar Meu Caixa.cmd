@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Instale Node.js 24 ou superior de https://nodejs.org/en/download
  echo Depois feche esta janela e abra o iniciador novamente.
  pause
  exit /b 1
)
node scripts/start.mjs
pause
