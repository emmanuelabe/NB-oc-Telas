@echo off
chcp 65001 >nul
title Respaldo de produccion - Nauty Blue
cd /d "%~dp0"
echo Se va a sacar una copia de seguridad de PRODUCCION (base de datos y fotos).
echo No cambia nada: la pagina puede seguir prendida.
echo.
node scripts\respaldo.mjs
echo.
if exist "C:\nauty-respaldos" explorer "C:\nauty-respaldos"
pause
