# Deja el agente de fichas arrancando solo y oculto cada vez que se prende Windows (carpeta Inicio
# del usuario) y lo prende de una vez. Correr en el PC que llega a la carpeta FICHAS de Trazos3:
#   npm run fichas:instalar            -> instala y arranca
#   npm run fichas:quitar              -> lo quita del inicio y lo detiene
# Lo que hace el agente queda en logs\agente-fichas.log.
param([switch]$Quitar)

$ErrorActionPreference = 'Stop'
$raiz = Split-Path -Parent $PSScriptRoot
$inicio = [Environment]::GetFolderPath('Startup')
$vbs = Join-Path $inicio 'Nauty Blue - agente de fichas.vbs'

function Detener-Agente {
    Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
        Where-Object { $_.CommandLine -like '*agente-fichas.mjs*' } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}

if ($Quitar) {
    if (Test-Path $vbs) { Remove-Item $vbs -Force }
    Detener-Agente
    Write-Host 'Agente de fichas quitado del inicio de Windows y detenido.'
    exit 0
}

$node = (Get-Command node -ErrorAction Stop).Source
$logs = Join-Path $raiz 'logs'
New-Item -ItemType Directory -Force $logs | Out-Null
$log = Join-Path $logs 'agente-fichas.log'
$script = Join-Path $raiz 'scripts\agente-fichas.mjs'

# cmd /c para mandar lo que escribe el agente al archivo; 0 = ventana oculta.
$cmd = "cmd /c cd /d ""$raiz"" && ""$node"" ""$script"" >> ""$log"" 2>&1"
$contenido = @"
' Arranca el agente de fichas técnicas de Nauty Blue (lee las OP de Diseño), oculto.
Set s = CreateObject("WScript.Shell")
s.Run "$($cmd.Replace('"', '""'))", 0, False
"@
Set-Content -Path $vbs -Value $contenido -Encoding Unicode

Detener-Agente
Start-Process -FilePath 'wscript.exe' -ArgumentList "`"$vbs`"" -WindowStyle Hidden
Start-Sleep -Seconds 4
Write-Host "Agente de fichas instalado: arranca solo con Windows ($vbs)."
Write-Host "Últimas líneas de $log :"
if (Test-Path $log) { Get-Content $log -Tail 5 }
