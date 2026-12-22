@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-DKTSCoRun.ps1"
if errorlevel 1 echo Installation failed; no overwrite or automatic cleanup was attempted.
pause
