@echo off
rem Makes the ERP server start automatically every time this PC is switched on,
rem before anyone logs in. Double-click it once; it asks for administrator rights.
rem Run it again after moving this folder. Remove it with uninstall-service.bat.
rem The work is done by install-service.ps1 in this folder.
setlocal
net session >nul 2>&1
if errorlevel 1 (
  echo Asking for administrator rights ...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-service.ps1"
echo.
pause
