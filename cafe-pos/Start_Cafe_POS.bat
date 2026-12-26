@echo off
setlocal
title Cafe POS Launcher
cd /d "%~dp0"
echo Starting Cafe POS in Microsoft Edge Kiosk Printing Mode...
set "EDGE_EXE="
for %%E in (msedge.exe) do set "EDGE_EXE=%%~$PATH:E"
if not defined EDGE_EXE if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "EDGE_EXE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not defined EDGE_EXE if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" set "EDGE_EXE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if not defined EDGE_EXE (
  echo Microsoft Edge was not found. Install Microsoft Edge or run the Tauri desktop app.
  pause
  exit /b 1
)
start /b cmd /c "npm run preview -- --port 4174 --host 127.0.0.1 >nul 2>&1"
timeout /t 2 /nobreak >nul
start "" "%EDGE_EXE%" --app="http://127.0.0.1:4174" --kiosk-printing --disable-session-crashed-bubble
endlocal
exit /b 0
