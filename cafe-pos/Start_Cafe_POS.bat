@echo off
setlocal
title Zuno Star Cafe POS Launcher
cd /d "%~dp0"

REM Verify Node.js and npm are installed before attempting local preview fallback
where node >nul 2>&1
if errorlevel 1 goto :missing_node
where npm >nul 2>&1
if errorlevel 1 goto :missing_node

if not exist "dist\index.html" (
  echo Building Zuno Star Cafe POS production bundle...
  call npm run build
  if errorlevel 1 (
    echo.
    echo [ERROR] Could not build Zuno Star Cafe POS web bundle.
    echo Please open the installed "Zuno Star Cafe POS" ^(Cafe POS^) desktop app from the Start Menu or Desktop shortcut instead.
    echo.
    pause
    exit /b 1
  )
)

echo Starting Zuno Star Cafe POS in Microsoft Edge Kiosk Printing Mode...
set "EDGE_EXE="
for %%E in (msedge.exe) do set "EDGE_EXE=%%~$PATH:E"
if not defined EDGE_EXE if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "EDGE_EXE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not defined EDGE_EXE if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" set "EDGE_EXE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if not defined EDGE_EXE (
  echo.
  echo Microsoft Edge was not found on this PC.
  echo Please open the installed "Zuno Star Cafe POS" ^(Cafe POS^) desktop app from the Start Menu or Desktop shortcut.
  echo.
  pause
  exit /b 1
)

start /b cmd /c "npm run preview -- --port 4174 --host 127.0.0.1 >nul 2>&1"
timeout /t 2 /nobreak >nul
start "" "%EDGE_EXE%" --app="http://127.0.0.1:4174" --kiosk-printing --disable-session-crashed-bubble
endlocal
exit /b 0

:missing_node
echo ============================================================================
echo   Zuno Star Cafe POS - Use the Installed Desktop App
echo ============================================================================
echo.
echo Node.js / npm is not installed on this Windows counter PC ^(which is normal!^).
echo This .bat script is only a developer browser-kiosk fallback.
echo.
echo To start billing with silent 80mm TVS receipt ^& KOT printing:
echo   - Open "Zuno Star Cafe POS" ^(Cafe POS^) from your Desktop shortcut
echo   - Or open the Windows Start Menu and search for "Cafe POS"
echo.
if exist "%LOCALAPPDATA%\Programs\Cafe POS\Cafe POS.exe" (
  echo Found installed Cafe POS desktop app! Launching it now...
  start "" "%LOCALAPPDATA%\Programs\Cafe POS\Cafe POS.exe"
  timeout /t 2 /nobreak >nul
  endlocal
  exit /b 0
)
if exist "%ProgramFiles%\Cafe POS\Cafe POS.exe" (
  echo Found installed Cafe POS desktop app! Launching it now...
  start "" "%ProgramFiles%\Cafe POS\Cafe POS.exe"
  timeout /t 2 /nobreak >nul
  endlocal
  exit /b 0
)
pause
endlocal
exit /b 1
