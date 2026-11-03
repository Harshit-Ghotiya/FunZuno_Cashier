@echo off
title FunZuno POS Launcher
echo Starting FunZuno Thermal Receipt POS in Native Windows App Mode...
set "APP_FILE=%~dp0FunZuno_POS.html"
if not exist "%APP_FILE%" (
  echo FunZuno_POS.html not found in this folder! Please keep both files in the same folder.
  pause
  exit /b
)
start "" msedge.exe --app="file:///%APP_FILE%" --kiosk-printing
exit
