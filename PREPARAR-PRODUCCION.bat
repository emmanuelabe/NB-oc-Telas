@echo off
chcp 65001 >nul
title Preparar produccion - Nauty Blue
cd /d "%~dp0"
echo Preparando la copia de PRODUCCION (el servidor) en C:\nauty-produccion ...
echo Tu proyecto de desarrollo no se modifica.
node scripts\produccion.mjs preparar
pause
