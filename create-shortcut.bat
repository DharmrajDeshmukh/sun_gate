@echo off
setlocal
title Create sun_gate Desktop Shortcut
cd /d "%~dp0"

powershell -NoProfile -Command "$dir = (Get-Location).Path; $ws = New-Object -ComObject WScript.Shell; $desktop = [Environment]::GetFolderPath('Desktop'); $lnk = Join-Path $desktop 'sun_gate.lnk'; $s = $ws.CreateShortcut($lnk); $s.TargetPath = Join-Path $dir 'run_sun_gate.bat'; $s.WorkingDirectory = $dir; $s.Description = 'Launch sun_gate GATE CBT Mock Exam Platform'; $s.Save(); Write-Host ('Shortcut created at: ' + $lnk)"
if errorlevel 1 (
    echo.
    echo [ERROR] Could not create shortcut.
    pause
    exit /b 1
)

echo.
echo Done! Now double-click the "sun_gate" shortcut on your Desktop to install (first time only) and open the app.
echo.
pause
exit /b 0
