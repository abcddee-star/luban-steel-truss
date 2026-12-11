@echo off
chcp 65001 >nul
cd /d "%~dp0"
start "lego-steel-server" /min cmd /c "node server.js"
timeout /t 2 >nul
start "" "http://127.0.0.1:8123"
