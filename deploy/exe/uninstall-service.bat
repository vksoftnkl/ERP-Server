@echo off
rem Stops the ERP server and stops it starting at boot (removes the "ERP Server"
rem scheduled task and its firewall rule). The server, .env and logs in this
rem folder are left alone. Double-click it; it asks for administrator rights.
setlocal
net session >nul 2>&1
if errorlevel 1 (
  echo Asking for administrator rights ...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
schtasks /query /tn "ERP Server" >nul 2>&1
if errorlevel 1 (
  echo The "ERP Server" task is not installed.
) else (
  rem End the task first, so erp-server-service.bat does not start the server again.
  schtasks /end /tn "ERP Server" >nul 2>&1
  schtasks /delete /tn "ERP Server" /f >nul
  echo Removed the "ERP Server" task. The server no longer starts at boot.
)
rem Stop the server run from this folder: erp-server.exe, or node.exe (see erp-server-service.bat).
powershell -NoProfile -Command "Get-Process -Name 'erp-server', 'node' -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith('%~dp0', 'OrdinalIgnoreCase') } | Stop-Process -Force"
netsh advfirewall firewall delete rule name="ERP Server" >nul 2>&1
echo To run it by hand: %~dp0start-erp-server.bat
echo.
pause
