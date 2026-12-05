@echo off
rem Starts a local web server for the game and opens it in your browser.
cd /d "%~dp0"
set PY="C:\Program Files\Blender Foundation\Blender 5.3\5.3\python\bin\python.exe"
where python >nul 2>nul && set PY=python
start "" http://localhost:8123/
%PY% tools\serve.py 8123
