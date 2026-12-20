@echo off
title AI CNC Studio Launcher
echo Starting AI CNC Studio Backend (FastAPI on port 8000)...
start "AI CNC Studio Backend" cmd /k "cd /d "%~dp0backend" && .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000"
echo Starting AI CNC Studio Frontend (Vite on port 5173)...
start "AI CNC Studio Frontend" cmd /k "set PATH=C:\Users\LENOVA\AppData\Local\Programs\nodejs;%PATH% && cd /d "%~dp0frontend" && npm.cmd run dev -- --host 127.0.0.1 --port 5173"
timeout /t 3 >nul
start "" "http://127.0.0.1:5173/"
