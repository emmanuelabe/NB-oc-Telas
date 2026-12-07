@echo off
chcp 65001 >nul
title Actualizar produccion - Nauty Blue
cd /d "%~dp0"
echo Antes de seguir: CIERRA la ventana donde corre el servidor de produccion.
pause
node scripts\produccion.mjs actualizar
pause
