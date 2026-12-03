@echo off
title Pharmigo Web Portal - MBA Software Hub
cd /d "%~dp0"
echo ============================================================
echo   PHARMIGO - CLOUD WEB PORTAL (PORT 5174)
echo   MBA Software Hub - +92 303 7700067
echo ============================================================
echo.
start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:5174"
echo Starting Vite Web Server on port 5174...
npm.cmd run dev
pause
