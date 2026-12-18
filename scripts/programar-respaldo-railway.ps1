# Programa el respaldo de la base de Railway todos los días a las 6:30 p. m. (después de la jornada).
#   npm run respaldo:programar           -> lo programa
#   npm run respaldo:programar -- -Quitar -> lo quita
# Si el PC está apagado a esa hora, corre apenas se prenda. Lo que hace queda en logs\respaldo-railway.log.
param([switch]$Quitar)
$ErrorActionPreference = 'Stop'
$nombre = 'Nauty Blue - respaldo Railway'
if ($Quitar) {
    Unregister-ScheduledTask -TaskName $nombre -Confirm:$false -ErrorAction SilentlyContinue
    Write-Host 'Respaldo diario quitado.'
    exit 0
}
$raiz = Split-Path -Parent $PSScriptRoot
$node = (Get-Command node -ErrorAction Stop).Source
New-Item -ItemType Directory -Force (Join-Path $raiz 'logs') | Out-Null
$log = Join-Path $raiz 'logs\respaldo-railway.log'
$accion = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument "/c cd /d `"$raiz`" && `"$node`" scripts\respaldo-railway.mjs >> `"$log`" 2>&1" -WorkingDirectory $raiz
$cuando = New-ScheduledTaskTrigger -Daily -At '18:30'
$ajustes = New-ScheduledTaskSettingsSet -StartWhenAvailable -DontStopIfGoingOnBatteries -AllowStartIfOnBatteries
Register-ScheduledTask -TaskName $nombre -Action $accion -Trigger $cuando -Settings $ajustes -Force | Out-Null
Write-Host "Listo: el respaldo de Railway corre todos los días a las 6:30 p. m. (registro en $log)."
