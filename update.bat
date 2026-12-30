@echo off
setlocal
title Update and Restart sun_gate
cd /d "%~dp0"

echo Stopping running sun_gate server...
call "%~dp0stop.bat"

echo Installing any new packages...
call npm install
if errorlevel 1 (
    echo.
    echo [ERROR] npm install failed. Copy the error above and share it so I can fix it.
    pause
    exit /b 1
)

echo Rebuilding frontend bundle...
call npm run build
if errorlevel 1 (
    echo.
    echo [ERROR] Build failed. Copy the error above and share it so I can fix it.
    pause
    exit /b 1
)

echo Restarting sun_gate...
call "%~dp0run_sun_gate.bat"
exit /b 0
