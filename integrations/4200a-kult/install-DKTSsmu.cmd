@echo off
rem Double-click on the 4200A. Close Clarius and KXCI first.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-DKTSsmu.ps1"
echo.
pause
