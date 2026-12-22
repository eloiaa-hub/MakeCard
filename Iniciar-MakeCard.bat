@echo off
rem Abre MakeCard en el navegador. Deja esta ventana abierta mientras trabajas.
cd /d "%~dp0"
set PY=python
where py >nul 2>nul && set PY=py
if exist ".venv\Scripts\python.exe" set PY=".venv\Scripts\python.exe"
%PY% iniciar.py --makecard
if errorlevel 1 (
  echo.
  echo No se ha podido abrir. Comprueba que tienes Python 3.9 o posterior: https://www.python.org/downloads/
  pause
)
