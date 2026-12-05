@echo off
cd /d "%~dp0"
echo Starting Kashish Monga Spider-Man Portfolio Server...
start "" "http://localhost:5173/"
node server.mjs
pause
