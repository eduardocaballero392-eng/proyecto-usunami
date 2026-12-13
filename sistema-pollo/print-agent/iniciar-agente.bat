@echo off
rem Inicia el Print Agent y lo vuelve a levantar si se cierra por un error.
chcp 65001 >nul
title IMPRESORAS La Parrillita - NO CERRAR
cd /d "%~dp0"
echo ==============================================================
echo    IMPRESORAS DE LA PARRILLITA
echo    Deja esta ventana abierta (puedes minimizarla).
echo    Si la cierras, los tickets dejan de imprimirse.
echo ==============================================================
echo.
:inicio
node agente.mjs
if %errorlevel%==3 (
  echo.
  echo Las impresoras YA estaban encendidas en otra ventana. Todo esta bien.
  echo Esta ventana se cierra sola en 8 segundos.
  timeout /t 8 /nobreak >nul
  exit /b 0
)
echo.
echo El agente se detuvo. Reiniciando en 10 segundos...
timeout /t 10 /nobreak >nul
goto inicio
