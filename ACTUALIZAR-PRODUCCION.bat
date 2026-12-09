@echo off
chcp 65001 >nul
title Actualizar produccion - Nauty Blue
cd /d "%~dp0"
echo Se va a actualizar produccion con lo que hay en desarrollo.
echo El servidor de produccion se apaga solo, se actualiza y se vuelve a prender.
echo (La pagina queda fuera de linea unos minutos mientras se compila.)
pause
node scripts\produccion.mjs actualizar
pause
