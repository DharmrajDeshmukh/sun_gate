@echo off
setlocal
cd /d "%~dp0"

echo Stopping sun_gate server on port 3000...
powershell -NoProfile -Command "$conns = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue; if (-not $conns) { Write-Host 'sun_gate is not currently running.'; exit 0 }; foreach ($p in ($conns.OwningProcess | Select-Object -Unique)) { $proc = Get-Process -Id $p -ErrorAction SilentlyContinue; if ($proc -and $proc.ProcessName -eq 'node') { Stop-Process -Id $p -Force; Write-Host ('Stopped sun_gate server (PID ' + $p + ').') } else { Write-Host ('Port 3000 is held by ' + $proc.ProcessName + ' (PID ' + $p + '), not stopped.') } }"
timeout /t 2 >nul
exit /b 0
