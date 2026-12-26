@echo off
rem Instala lo que hace falta para leer TIFF y exportar en CMYK. Solo hay que hacerlo una vez.
cd /d "%~dp0"
set PY=python
where py >nul 2>nul && set PY=py
%PY% -m venv .venv
if errorlevel 1 (
  echo No se ha encontrado Python 3.9 o posterior: https://www.python.org/downloads/
  pause
  exit /b 1
)
.venv\Scripts\python.exe -m pip install -r requirements.txt
if errorlevel 1 ( echo No se han podido instalar las librerias. ) else ( echo Listo. Abre MakeCard, EscCard, HeroCard o PrintCard con Iniciar. )
pause
