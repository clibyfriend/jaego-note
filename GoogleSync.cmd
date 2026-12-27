@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js 24 is required: https://nodejs.org/ & pause & exit /b 1)
if not exist "node_modules\firebase-tools" call npm.cmd ci || (pause & exit /b 1)
call npm.cmd run cloud
pause
