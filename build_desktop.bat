@echo off
title Pharmigo Desktop App Builder
echo ============================================================
echo   PHARMIGO - BUILDING WINDOWS STANDALONE PORTABLE EXE
echo ============================================================
echo.
npm.cmd run electron:pack
echo.
echo Build finished! Check the release folder.
pause
