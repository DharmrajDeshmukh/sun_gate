@echo off
setlocal
title sun_gate Launcher
cd /d "%~dp0"

echo ==========================================
echo   sun_gate - GATE CBT Mock Exam Launcher
echo ==========================================
echo Folder: %CD%
echo.

REM 1. Check Node.js
where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js is NOT installed or not in PATH.
    echo Please install Node.js LTS from https://nodejs.org/ and run this again.
    echo.
    pause
    exit /b 1
)
for /f "delims=" %%v in ('node -v') do echo Node.js found: %%v

REM 2. If sun_gate is already running, just open the browser
powershell -NoProfile -Command "try { $r = Invoke-RestMethod -Uri 'http://localhost:3000/api/health' -TimeoutSec 2; if ($r.app -eq 'sun_gate') { exit 0 } else { exit 1 } } catch { exit 1 }"
if not errorlevel 1 (
    echo sun_gate is already running! Opening http://localhost:3000 ...
    start "" "http://localhost:3000"
    timeout /t 2 >nul
    exit /b 0
)

REM 3. First-time setup: npm install
set "NEED_INSTALL=0"
if not exist "node_modules\express" set "NEED_INSTALL=1"
if not exist "node_modules\.bin\vite.cmd" set "NEED_INSTALL=1"
if not exist "node_modules\@supabase\supabase-js" set "NEED_INSTALL=1"
if "%NEED_INSTALL%"=="1" (
    echo.
    echo [1/3] Installing packages ^(takes ~20-40 seconds^)...
    call npm install
    if errorlevel 1 (
        echo.
        echo [ERROR] npm install failed. Copy the error above and share it so I can fix it.
        echo.
        pause
        exit /b 1
    )
)

REM 4. Build frontend if missing
if not exist "dist\index.html" (
    echo.
    echo [2/3] Building frontend bundle...
    call npm run build
    if errorlevel 1 (
        echo.
        echo [ERROR] npm run build failed. Copy the error above and share it so I can fix it.
        echo.
        pause
        exit /b 1
    )
)

REM 5. Initialize SQLite DB if missing
if not exist "data" mkdir "data"
if not exist "data\sun_gate.db" (
    echo.
    echo [3/3] Initializing SQLite database...
    call npm run db:init
    if errorlevel 1 (
        echo.
        echo [ERROR] Database initialization failed. Copy the error above and share it so I can fix it.
        echo.
        pause
        exit /b 1
    )
)

REM 6. Start Node server detached in background and log output
echo.
echo Starting sun_gate server at http://localhost:3000 ...
powershell -NoProfile -Command "$wd = (Get-Location).Path; $node = (Get-Command node).Source; Start-Process -FilePath $node -ArgumentList 'server/index.js' -WorkingDirectory $wd -WindowStyle Hidden -RedirectStandardOutput (Join-Path $wd 'data\server.log') -RedirectStandardError (Join-Path $wd 'data\server-error.log')"
if errorlevel 1 (
    echo.
    echo [ERROR] Failed to start the Node.js background process.
    pause
    exit /b 1
)

REM 7. Wait up to 15 seconds for server to respond
powershell -NoProfile -Command "$ok = $false; for ($i = 0; $i -lt 30; $i++) { try { $r = Invoke-RestMethod -Uri 'http://localhost:3000/api/health' -TimeoutSec 1; if ($r.app -eq 'sun_gate') { $ok = $true; break } } catch {}; Start-Sleep -Milliseconds 500 }; if ($ok) { exit 0 } else { exit 1 }"
if errorlevel 1 (
    echo.
    echo [ERROR] sun_gate server did not start on http://localhost:3000.
    echo --- data\server-error.log ---
    if exist "data\server-error.log" type "data\server-error.log"
    echo --- data\server.log ---
    if exist "data\server.log" type "data\server.log"
    echo.
    pause
    exit /b 1
)

REM 8. Open browser automatically
start "" "http://localhost:3000"
echo.
echo [OK] sun_gate is running at http://localhost:3000
echo Use stop.bat anytime if you want to shut it down.
timeout /t 2 >nul
exit /b 0
