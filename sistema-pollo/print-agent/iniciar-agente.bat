@echo off
rem Inicia el Print Agent y lo vuelve a levantar si se cierra por un error.
title Print Agent - La Parrillita
cd /d "%~dp0"
:inicio
node agente.mjs
echo El agente se detuvo. Reiniciando en 10 segundos... (cierra esta ventana para detenerlo)
timeout /t 10 /nobreak >nul
goto inicio
