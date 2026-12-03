@echo off
cd /d "%~dp0"
start "" http://localhost:5190
python -m http.server 5190 --bind 127.0.0.1
