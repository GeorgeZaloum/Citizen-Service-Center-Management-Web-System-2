@echo off
chcp 65001 >nul
rem Builds the citizens' Android app (APK) into ..\..\تطبيق أندرويد\CSC-App.apk
rem Gradle cannot read the Arabic folder name, so it builds through an English junction to this folder.
setlocal
set "LINK=%USERPROFILE%\csc-app"
if not exist "%LINK%" mklink /J "%LINK%" "%~dp0." >nul
cd /d "%LINK%"
rem The app talks to this computer: its Wi-Fi/Ethernet address (not a VPN) is built into the app.
for /f "usebackq delims=" %%i in (`powershell -NoProfile -Command "(Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -and $_.IPv4DefaultGateway.NextHop -ne '0.0.0.0' -and $_.NetAdapter.Status -eq 'Up' } | Sort-Object { if ($_.InterfaceAlias -match 'Wi-?Fi|WLAN') { 0 } else { 2 } } | Select-Object -First 1).IPv4Address.IPAddress"`) do set "LANIP=%%i"
if "%LANIP%"=="" (echo No local network: connect to Wi-Fi first. & goto :error)
echo VITE_APP_SERVER=http://%LANIP%:8000> .env.android.local
echo Server built into the app: http://%LANIP%:8000
call npx tsc -b || goto :error
call npx vite build --mode android --outDir dist-app || goto :error
call npx cap sync android || goto :error
cd /d "%LINK%\android"
call "%LINK%\android\gradlew.bat" assembleDebug || goto :error
copy /y "%LINK%\android\app\build\outputs\apk\debug\app-debug.apk" "%~dp0..\..\تطبيق أندرويد\CSC-App.apk" >nul
echo APK ready: تطبيق أندرويد\CSC-App.apk
exit /b 0
:error
echo Build failed.
pause
exit /b 1
