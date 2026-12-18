@echo off
chcp 65001 >nul
title Respaldo de la base de Railway - Nauty Blue
cd /d "%~dp0"
echo Se va a sacar una copia de seguridad de la base de Railway (no cambia nada).
echo.
node scripts\respaldo-railway.mjs
echo.
if exist "C:\Dumesa\respaldos" explorer "C:\Dumesa\respaldos"
pause
