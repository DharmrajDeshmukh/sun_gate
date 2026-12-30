@echo off
setlocal
title sun_gate One-Time Setup (Windows)
cd /d "%~dp0"

echo ==================================================
echo   sun_gate - One-Time Friend Setup (Windows)
echo ==================================================
echo.

REM 1. Check Node.js (v18+ required; v22.5+ recommended for local SQLite fallback)
where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js is NOT installed.
    echo Download and install Node.js LTS from: https://nodejs.org/
    echo After installing, close this window and run setup.bat again.
    echo.
    pause
    exit /b 1
)
for /f "delims=" %%v in ('node -v') do echo [OK] Node.js found: %%v

REM Check minimum major version >= 18
powershell -NoProfile -Command "$v = (node -v).TrimStart('v').Split('.')[0]; if ([int]$v -lt 18) { exit 1 } else { exit 0 }"
if errorlevel 1 (
    echo [ERROR] Node.js v18+ is required. Please upgrade from https://nodejs.org/
    pause
    exit /b 1
)

REM 2. Ensure .env exists
if not exist ".env" (
    if exist ".env.example" (
        copy /Y ".env.example" ".env" >nul
        echo.
        echo [ACTION NEEDED] Created .env from .env.example!
        echo Open .env in Notepad and paste the shared Supabase keys sent by your group admin:
        echo   VITE_APP_MODE=shared
        echo   VITE_SUPABASE_URL=...
        echo   VITE_SUPABASE_ANON_KEY=...
        echo.
    ) else (
        echo [WARNING] .env.example not found. Please create .env manually.
    )
) else (
    echo [OK] .env file already exists.
)

REM 3. Install dependencies once
echo.
echo Installing dependencies ^(one time only, ~20-40 seconds^)...
call npm install
if errorlevel 1 (
    echo.
    echo [ERROR] npm install failed. Share the error above with your group admin.
    pause
    exit /b 1
)

echo.
echo ==================================================
echo   Setup Complete!
echo ==================================================
echo 1. Make sure your .env file has the shared Supabase keys.
echo 2. Run this command to launch sun_gate:
echo.
echo      npm run dev
echo.
echo    Then open http://localhost:5173 in your browser.
echo    ^(Or run run_sun_gate.bat for offline Local SQLite mode at http://localhost:3000^)
echo.
pause
exit /b 0
