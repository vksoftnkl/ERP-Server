# Makes the ERP server start automatically when this PC is switched on, before
# anyone logs in. It adds the Task Scheduler task "ERP Server", which runs
# erp-server-service.bat as SYSTEM at every boot. That script waits for
# PostgreSQL, runs the server and starts it again if it stops. The server is
# "node.exe dist\src\main.js" when both are in this folder, else erp-server.exe.
# It also opens the server's port in Windows Firewall so other PCs can connect.
#
# Run install-service.bat (it asks for administrator rights and calls this file).
# Run it again after moving this folder. Remove it with uninstall-service.bat.
$ErrorActionPreference = 'Stop'
$TaskName = 'ERP Server'
$Dir = $PSScriptRoot
$Runner = Join-Path $Dir 'erp-server-service.bat'
$Exe = Join-Path $Dir 'erp-server.exe'
$Node = Join-Path $Dir 'node.exe'
$MainJs = Join-Path $Dir 'dist\src\main.js'
# The same choice erp-server-service.bat makes.
$UseNode = (Test-Path -LiteralPath $Node) -and (Test-Path -LiteralPath $MainJs)
$ProcName = if ($UseNode) { 'node.exe' } else { 'erp-server.exe' }

try {
  $me = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
  if (-not $me.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'This needs administrator rights. Run install-service.bat instead.'
  }
  $needed = @($Runner)
  if (-not $UseNode) { $needed += $Exe }
  foreach ($path in $needed) {
    if (-not (Test-Path -LiteralPath $path)) { throw "$path is missing." }
  }
  $envFile = Join-Path $Dir '.env'
  if (-not (Test-Path -LiteralPath $envFile)) {
    throw "$envFile is missing. Copy .env.example to .env and fill in the CHANGE_ME values first."
  }

  # As in the server: when a name appears twice in .env, the last line wins.
  $envLines = Get-Content -LiteralPath $envFile
  function Get-EnvValue([string]$Name, [string]$Default) {
    $line = $envLines | Where-Object { $_ -match "^\s*$Name\s*=" } | Select-Object -Last 1
    if (-not $line) { return $Default }
    $value = ($line -replace "^\s*$Name\s*=", '').Trim().Trim('"', "'")
    if ($value) { return $value }
    return $Default
  }
  $Port = [int](Get-EnvValue 'PORT' '3011')
  $Prefix = Get-EnvValue 'API_PREFIX' 'api'
  $Version = Get-EnvValue 'API_VERSION' '1'
  $Scheme = 'http'
  if ((Get-EnvValue 'HTTPS_ENABLED' 'false') -eq 'true') { $Scheme = 'https' }
  $HealthUrl = "${Scheme}://127.0.0.1:$Port/$Prefix/v$Version/health"

  # Stop the task's own copy, and a copy started by hand from this folder
  # (start-erp-server.bat), so the port is free for the task.
  if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
    Stop-ScheduledTask -TaskName $TaskName
  }
  Get-Process -Name 'erp-server', 'node' -ErrorAction SilentlyContinue |
    Where-Object { $_.Path -eq $Exe -or $_.Path -eq $Node } |
    ForEach-Object {
      Write-Host "Stopping the ERP server already running from this folder (pid $($_.Id)) ..."
      Stop-Process -Id $_.Id -Force
      $_.WaitForExit(10000) | Out-Null
    }

  $busy = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
  if ($busy) {
    $owners = ($busy | ForEach-Object { (Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue).ProcessName } |
      Sort-Object -Unique) -join ', '
    Write-Warning "Another program ($owners) is using port $Port. The server will keep retrying until that port is free."
  }

  # cmd /c ""path"": the outer quotes are stripped, so a folder with spaces works.
  $action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument "/c `"`"$Runner`"`"" -WorkingDirectory $Dir
  $trigger = New-ScheduledTaskTrigger -AtStartup
  $principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
  # No 3-day time limit (the Task Scheduler default), normal priority (the
  # default 7 is below normal), and run on a laptop on battery too.
  $settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -Priority 4 `
    -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
    -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew
  Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal `
    -Settings $settings -Description "Starts the ERP server in $Dir when the PC boots. Written by install-service.ps1." `
    -Force | Out-Null

  # A program running in the background as SYSTEM never shows the firewall
  # prompt, so open the port here. Any profile: shop networks are often "Public".
  Get-NetFirewallRule -DisplayName $TaskName -ErrorAction SilentlyContinue | Remove-NetFirewallRule
  New-NetFirewallRule -DisplayName $TaskName -Direction Inbound -Action Allow -Protocol TCP -LocalPort $Port `
    -Profile Any -Description "Lets other PCs reach the ERP server on port $Port." | Out-Null

  Start-ScheduledTask -TaskName $TaskName
  Write-Host "Installed the scheduled task '$TaskName' (runs as SYSTEM, starts at every boot)."
  Write-Host "Windows Firewall: inbound TCP port $Port is open."

  if ($Scheme -eq 'https') {
    # The server's own certificate is usually self-signed.
    [Net.ServicePointManager]::ServerCertificateValidationCallback = { $true }
  }
  Write-Host -NoNewline "Waiting for the server to answer on port $Port "
  $ok = $false
  for ($i = 0; $i -lt 90; $i++) {
    try {
      $response = Invoke-WebRequest -Uri $HealthUrl -UseBasicParsing -TimeoutSec 2
      if ($response.StatusCode -eq 200) { $ok = $true; break }
    } catch { }
    Write-Host -NoNewline '.'
    Start-Sleep -Seconds 1
  }
  Write-Host ''

  if ($ok) {
    Write-Host "The ERP server is running: $HealthUrl" -ForegroundColor Green
  } else {
    Write-Warning 'The server did not answer yet. Its latest output:'
    foreach ($log in 'logs\service.log', 'logs\error.log') {
      $path = Join-Path $Dir $log
      if (Test-Path -LiteralPath $path) {
        Write-Host "--- $log"
        Get-Content -LiteralPath $path -Tail 20
      }
    }
  }

  Write-Host @"

  In an administrator Command Prompt:
  Status:    schtasks /query /tn "$TaskName"
  Stop:      schtasks /end /tn "$TaskName" & taskkill /im $ProcName /f
  Start:     schtasks /run /tn "$TaskName"
  Restart:   taskkill /im $ProcName /f     (it starts again within 10 s; use after changing .env)
  Logs:      $Dir\logs  (app.log, error.log, service.log)
  Remove:    $Dir\uninstall-service.bat
  To replace the server files: Stop, copy the new files, then Start.
"@
  if (-not $ok) { exit 1 }
} catch {
  Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
  exit 1
}
