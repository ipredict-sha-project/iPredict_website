@echo off
cd /d "%~dp0IPredict-Website"

if not exist node_modules (
  echo Installing dependencies...
  npm install
)

npm run dev
pause
