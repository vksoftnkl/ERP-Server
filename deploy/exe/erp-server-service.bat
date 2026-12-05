@echo off
rem Started by the "ERP Server" scheduled task at every boot (see install-service.bat);
rem not meant to be run by hand. Waits until PostgreSQL accepts connections, so the
rem server does not start before the database, then runs the server in this folder
rem and starts it again whenever it stops.
rem
rem Which server: when node.exe and dist\src\main.js are both in this folder, it runs
rem "node.exe dist\src\main.js", the same as start-erp-server.bat on a PC where
rem erp-server.exe does not start. Otherwise it runs erp-server.exe.
rem
rem The server writes its own logs\app.log and logs\error.log. This script writes
rem logs\service.log: when the server started and stopped, plus anything it printed
rem as an error (a crash before its logger was up included).
setlocal
cd /d "%~dp0"
if not exist logs mkdir logs
set "LOG=logs\service.log"

if not exist ".env" (
  echo [%date% %time%] .env is missing in %cd%. Copy .env.example to .env and fill in the CHANGE_ME values.>>"%LOG%"
  exit /b 1
)

set "DB_HOST="
set "DB_PORT="
for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
  if /i "%%A"=="DB_HOST" set "DB_HOST=%%B"
  if /i "%%A"=="DB_PORT" set "DB_PORT=%%B"
)
if not defined DB_HOST set "DB_HOST=localhost"
if not defined DB_PORT set "DB_PORT=5432"

set "RUN=erp-server.exe"
if exist "node.exe" if exist "dist\src\main.js" set "RUN=node.exe dist\src\main.js"

:loop
call :rotate
powershell -NoProfile -ExecutionPolicy Bypass -Command "for ($i = 0; $i -lt 120; $i++) { try { $c = New-Object Net.Sockets.TcpClient; $c.Connect('%DB_HOST%'.Trim(), [int]'%DB_PORT%'.Trim()); $c.Close(); exit 0 } catch { Start-Sleep -Seconds 1 } }; exit 1"
if errorlevel 1 (
  echo [%date% %time%] PostgreSQL at %DB_HOST%:%DB_PORT% did not answer within 120 s; still waiting.>>"%LOG%"
  goto loop
)
echo [%date% %time%] Starting %RUN%>>"%LOG%"
%RUN% >nul 2>>"%LOG%"
echo [%date% %time%] The server stopped with exit code %errorlevel%; starting it again in 10 s.>>"%LOG%"
ping -n 11 127.0.0.1 >nul
goto loop

:rotate
rem Keep service.log under about 10 MB: a bigger one moves to service.log.old.
if exist "%LOG%" for %%F in ("%LOG%") do if %%~zF gtr 10485760 move /y "%LOG%" "%LOG%.old" >nul
exit /b 0
