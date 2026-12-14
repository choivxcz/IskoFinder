@echo off
rem Starts the API (new window) and the web app (this window) for local development.
start "IskolarFinder API" cmd /k "cd /d %~dp0backend && venv\Scripts\python -m uvicorn app.main:app --reload"
cd /d %~dp0web && npm run dev
