@echo off
rem Double-click: this computer becomes the server of the Android app (backend + site on the local network).
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-dev.ps1" -Lan -NoBrowser %*
if errorlevel 1 pause
