@echo off
chcp 65001 >nul
title Servidor de produccion - Nauty Blue (puerto 3001)
cd /d C:\nauty-produccion
rem Si el tunel fijo de Cloudflare esta instalado como servicio, no hace falta el temporal.
sc query cloudflared >nul 2>nul
if errorlevel 1 (
  where cloudflared >nul 2>nul && start "Tunel Cloudflare temporal" cmd /k cloudflared tunnel --url http://localhost:3001
) else (
  echo Tunel fijo de Cloudflare activo: https://nautyblueoc.top
)
echo Servidor de produccion en http://localhost:3001  (no cierres esta ventana)
npm start -- -p 3001
pause
