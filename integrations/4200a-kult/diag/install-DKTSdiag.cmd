@echo off
rem Diagnostic timing module for Claude. Double-click on the 4200A with Clarius and KXCI closed.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-DKTSsmu.ps1" -Lib DKTSdiag -Modules Dktstiming
echo.
pause
