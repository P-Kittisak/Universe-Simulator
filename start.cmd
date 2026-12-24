@echo off
rem Starts Universe Simulator in the browser. Needs Node.js 22.12 or newer; versions installed with nvm-windows are found by themselves.
setlocal
cd /d "%~dp0"
set "NEED=const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=12)?0:1)"
node -e "%NEED%" >nul 2>nul && goto run
if not defined NVM_HOME set "NVM_HOME=%LOCALAPPDATA%\nvm"
for /d %%D in ("%NVM_HOME%\v22.*" "%NVM_HOME%\v24.*" "%NVM_HOME%\v26.*") do (
  "%%~D\node.exe" -e "%NEED%" >nul 2>nul && set "FOUND=%%~D"
)
if defined FOUND set "PATH=%FOUND%;%PATH%"
node -e "%NEED%" >nul 2>nul && goto run
echo Node.js 22.12 or newer is needed. Download it from https://nodejs.org and start this file again.
pause
exit /b 1
:run
if not exist node_modules call npm install || goto failed
if not exist dist\index.html call npm run build || goto failed
if /i "%~1"=="phone" goto phone
echo.
echo Universe Simulator: http://localhost:4173   Close this window to stop it.
if defined NO_OPEN (call npx vite preview --port 4173 --strictPort) else (call npx vite preview --port 4173 --strictPort --open)
if not errorlevel 1 exit /b 0
goto failed
:phone
node scripts\serve.mjs 4174 phone
if not errorlevel 1 exit /b 0
:failed
echo.
echo Something went wrong. The message above says what.
pause
exit /b 1
