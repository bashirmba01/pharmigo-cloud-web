@echo off
title Pharmigo Desktop App - MBA Software Hub
cd /d "%~dp0"
echo ============================================================
echo   PHARMIGO - SMART PHARMACY ERP (DESKTOP EDITION)
echo   MBA Software Hub Official Desktop Launcher
echo ============================================================
echo.
taskkill /F /IM electron.exe >nul 2>&1
timeout /t 1 /nobreak >nul
if not exist "dist\index.html" (
  echo [Building production assets...]
  call npm.cmd run build
)
echo Starting Standalone Desktop Application...
npm.cmd run electron:start
pause
