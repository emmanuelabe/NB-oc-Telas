# Imprime etiquetas de rollos en la Brother QL-800, en el rollo continuo de 62 mm.
# Misma etiqueta de la pantalla (96 x 62 mm), cortada justo a su largo para no gastar rollo de más:
#   arriba el QR y los datos del rollo; abajo el código de barras (para la pistola) y el ID.
# Lo llama el servidor (src/modules/etiquetas/brother.js) con un JSON:
#   { impresora, etiquetas: [{ codigo, tipo, color, lineas[], qrBmp, barrasBmp, barrasModulos }] }
#   qrBmp y barrasBmp son imágenes BMP en blanco y negro (base64) que ya vienen dibujadas: aquí
#   solo se pegan, que es mucho más rápido que dibujar el QR cuadrito por cuadrito.
# Dos formas de usarlo:
#   imprimir-brother.ps1 <Archivo> <Resultado>   → imprime un trabajo y se cierra.
#   imprimir-brother.ps1 -Servidor               → se queda abierto: por cada línea "<Archivo><TAB><Resultado>"
#                                                   que recibe imprime ese trabajo y responde "LISTO".
# Antes de imprimir revisa que la Brother esté conectada y lista; después sigue el trabajo en la
# cola de Windows hasta que sale. Si algo falla (sin papel, tapa abierta, desconectada...) cancela
# el trabajo y deja el motivo en $Resultado: { ok, motivo, detalle }.
param([string]$Archivo, [string]$Resultado, [switch]$Servidor)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$LARGO = 96   # mm, largo de cada etiqueta (lo que se corta del rollo)
$ANCHO = 62   # mm, ancho del rollo
$SIN_DETALLE = 'Se ha detectado un error sin detalle: revisa el papel, el cable, etc.'

# Tiempos del trabajo (ms), para medir: revisar la impresora, enviarlo a Windows e imprimir.
$script:tiempos = @{}

function Escribir-Resultado([bool]$ok, [string]$motivo, [string]$detalle) {
    $json = [pscustomobject]@{
        ok = $ok; motivo = $motivo; detalle = $detalle
        msRevisar = $script:tiempos.revisar; msEnviar = $script:tiempos.enviar; msImprimir = $script:tiempos.imprimir
    } | ConvertTo-Json -Compress
    [System.IO.File]::WriteAllText($script:salida, $json, (New-Object System.Text.UTF8Encoding($false)))
}

# Motivo (en palabras sencillas) por el que la impresora no puede imprimir ahora, o $null si está lista.
# $estado es el PrinterStatus de Windows (Get-Printer) o el JobStatus de un trabajo (Get-PrintJob).
function Motivo-DeEstado([string]$estado) {
    if (-not $estado) { return $null }
    if ($estado -match 'PaperOut') { return 'La Brother no tiene papel: se acabó el rollo o no está bien puesto.' }
    if ($estado -match 'PaperJam') { return 'Se atascó el papel en la Brother.' }
    if ($estado -match 'DoorOpen') { return 'La tapa del rollo de la Brother está abierta.' }
    if ($estado -match 'PaperProblem') { return 'Hay un problema con el rollo de la Brother: revisa que sea el correcto y que esté bien puesto.' }
    if ($estado -match 'Offline|NotAvailable') { return 'La Brother está apagada o desconectada del computador.' }
    if ($estado -match 'Paused') { return 'La cola de impresión de la Brother está en pausa en el computador.' }
    if ($estado -match 'Error|UserIntervention|Blocked|OutputBinFull') { return $SIN_DETALLE }
    return $null
}

# Cuando la Brother falla, Windows solo dice "Error"; el motivo real lo muestra el monitor de estado
# de Brother (bsq16am.exe) en su ventanita. Se lee esa ventana (hasta $segundos) y se pasa a palabras sencillas.
# Devuelve @(motivo, textoDelMonitor) o $null si no se pudo leer.
function Motivo-MonitorBrother([int]$segundos = 6) {
    try { Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes } catch { return $null }
    $raiz = [System.Windows.Automation.AutomationElement]::RootElement
    $patron = 'error|paper|roll|media|label|cover|cutter|feed|empty|jam|open|papel|rollo|cubierta|tapa|cortador|comunicaci'
    for ($t = 0; $t -lt $segundos * 2; $t++) {
        foreach ($proceso in @(Get-Process bsq16am -ErrorAction SilentlyContinue)) {
            $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ProcessIdProperty, [int]$proceso.Id)
            foreach ($ventana in $raiz.FindAll([System.Windows.Automation.TreeScope]::Children, $cond)) {
                $todo = $ventana.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
                foreach ($el in $todo) {
                    $texto = ([string]$el.Current.Name).Trim()
                    if ($texto.Length -ge 12 -and $texto -match $patron -and $texto -notmatch '^Etiquetas Nauty Blue') {
                        $motivo =
                            if ($texto -match 'comunicaci|communication') { 'La Brother no se comunica con el computador: revisa el cable USB, que esté prendida y que la luz "Editor Lite" esté apagada.' }
                            elseif ($texto -match 'cover|cubierta|tapa|open|abiert') { 'La tapa del rollo de la Brother está abierta.' }
                            elseif ($texto -match 'cutter|cortador') { 'El cortador de la Brother está trabado: revisa que no haya papel atascado.' }
                            elseif ($texto -match 'jam|atasc') { 'Se atascó el papel en la Brother.' }
                            elseif ($texto -match 'end of|empty|out of|no paper|no media|sin papel|se acab|fin del rollo') { 'La Brother no tiene papel: se acabó el rollo o no está bien puesto.' }
                            elseif ($texto -match 'feed|aliment') { 'El papel de la Brother no avanza: revisa que el rollo esté bien puesto.' }
                            elseif ($texto -match 'type|wrong|incorrect|tipo|incorrect|DK-') { 'El rollo puesto en la Brother no es el que tiene configurado el computador.' }
                            else { "La Brother dice: $texto" }
                        return @($motivo, $texto)
                    }
                }
            }
        }
        Start-Sleep -Milliseconds 500
    }
    return $null
}

# ¿Está la Brother enchufada por USB y prendida? (si no, Windows no ve el dispositivo USB)
# Se pregunta solo por ese dispositivo (WMI con filtro): revisar todos los del PC tardaba 1 a 2 segundos.
function Motivo-Conexion([string]$nombre) {
    $usb = $null
    try {
        $filtro = "Name = '" + $nombre.Replace('\', '\\').Replace("'", "\'") + "' AND PNPDeviceID LIKE 'USB\\%'"
        $usb = @(Get-CimInstance -ClassName Win32_PnPEntity -Filter $filtro -ErrorAction Stop | ForEach-Object { [pscustomobject]@{ Status = $_.Status } })
    } catch {
        $usb = @(Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.InstanceId -like 'USB\*' -and $_.FriendlyName -eq $nombre })
    }
    if ($usb.Count -eq 0) { return 'La Brother está apagada o el cable USB no está conectado al computador.' }
    if ($usb[0].Status -ne 'OK') { return "La Brother está conectada pero Windows no la reconoce bien (estado: $($usb[0].Status))." }
    return $null
}

# Fuentes ya creadas (crear una fuente nueva por cada línea y cada sticker es lento).
$script:fuentes = @{}
function Fuente([single]$puntos, [bool]$negrita) {
    $clave = "$puntos|$negrita"
    if (-not $script:fuentes.ContainsKey($clave)) {
        $estilo = if ($negrita) { [System.Drawing.FontStyle]::Bold } else { [System.Drawing.FontStyle]::Regular }
        $script:fuentes[$clave] = New-Object System.Drawing.Font('Arial', $puntos, $estilo, [System.Drawing.GraphicsUnit]::Point)
    }
    return $script:fuentes[$clave]
}

# Imagen (BMP en base64) que viene dibujada desde el servidor.
function Imagen-De([string]$base64) {
    $bytes = [Convert]::FromBase64String($base64)
    $ms = New-Object System.IO.MemoryStream(, $bytes)
    return New-Object System.Drawing.Bitmap($ms)
}

function Imprimir-Trabajo([string]$Archivo, [string]$Resultado) {
    $script:salida = $Resultado
    $script:tiempos = @{}
    # Cualquier error que no se haya previsto: se avisa con el mensaje general.
    try {
        Imprimir-Etiquetas $Archivo
    } catch {
        Escribir-Resultado $false $SIN_DETALLE ([string]$_.Exception.Message)
    }
}

function Imprimir-Etiquetas([string]$Archivo) {
    $datos = Get-Content -LiteralPath $Archivo -Raw -Encoding UTF8 | ConvertFrom-Json
    $etiquetas = @($datos.etiquetas)
    if ($etiquetas.Count -eq 0) { Escribir-Resultado $true $null $null; return }

    $doc = New-Object System.Drawing.Printing.PrintDocument
    $doc.PrinterSettings.PrinterName = $datos.impresora
    if (-not $doc.PrinterSettings.IsValid) {
        Escribir-Resultado $false "No se encontró la impresora ""$($datos.impresora)"" en el computador." 'PrinterSettings.IsValid = false'
        return
    }

    # Revisión antes de imprimir.
    $reloj = [System.Diagnostics.Stopwatch]::StartNew()
    $motivo = Motivo-Conexion $datos.impresora
    $impresora = Get-Printer -Name $datos.impresora
    if (-not $motivo) { $motivo = Motivo-DeEstado ([string]$impresora.PrinterStatus) }
    if ($motivo) {
        Escribir-Resultado $false $motivo "Estado de la impresora: $($impresora.PrinterStatus)"
        return
    }

    # Nombre único para encontrar este trabajo en la cola (puede haber pedidos de varios equipos).
    $doc.DocumentName = 'Etiquetas Nauty Blue ' + [guid]::NewGuid().ToString('N').Substring(0, 8)
    # Tamaño en centésimas de pulgada: el driver lo toma como el largo de corte del rollo continuo.
    $doc.DefaultPageSettings.PaperSize = New-Object System.Drawing.Printing.PaperSize('62mm', [int][Math]::Round($ANCHO / 0.254), [int][Math]::Round($LARGO / 0.254))
    $doc.DefaultPageSettings.Landscape = $true
    $doc.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins(0, 0, 0, 0)

    # Lo que usa cada página, en el ámbito del script (lo lee el evento PrintPage).
    $script:pag = @{ etiquetas = $etiquetas; i = 0; fCodigo = (Fuente 8 $false); negro = [System.Drawing.Brushes]::Black }

    $doc.add_PrintPage({
        param($s, $e)
        $g = $e.Graphics
        $g.PageUnit = [System.Drawing.GraphicsUnit]::Millimeter
        $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::None
        # Las imágenes del QR y las barras se agrandan sin suavizar: quedan negras y nítidas.
        $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
        $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
        $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
        # El origen de la hoja está corrido por el margen que la impresora no alcanza a imprimir.
        $g.TranslateTransform([single](-$e.PageSettings.HardMarginX * 0.254), [single](-$e.PageSettings.HardMarginY * 0.254))

        $pag = $script:pag
        $etiquetas = $pag.etiquetas
        $negro = $pag.negro
        $fCodigo = $pag.fCodigo
        $et = $etiquetas[$pag.i]
        $alto = 41 + 1.5 + 9 + 3.5
        $y0 = 3 + (($ANCHO - 6) - $alto) / 2

        # QR de 41 mm (con 1 módulo de margen, como en pantalla): ya viene dibujado como imagen.
        $qr = Imagen-De $et.qrBmp
        try { $g.DrawImage($qr, [single]3.5, [single]$y0, [single]41, [single]41) } finally { $qr.Dispose() }

        # Datos a la derecha del QR, centrados en su alto.
        $xT = 3.5 + 41 + 4
        $anchoT = $LARGO - 3.5 - $xT
        # Si los datos no caben en el alto del QR (nombres largos), la letra se achica hasta que quepan.
        $textos = @(@('NAUTY BLUE', 8.5, $false), @("Tela: $($et.tipo)", 12.5, $true))
        if ($et.color) { $textos += , @("Color: $($et.color)", 10, $true) }
        foreach ($l in @($et.lineas)) { if ($l) { $textos += , @([string]$l, 8.5, $false) } }
        $escala = 1.0
        do {
            $bloques = foreach ($t in $textos) { , @($t[0], (Fuente ([single]($t[1] * $escala)) $t[2])) }
            $medidas = foreach ($b in $bloques) { $g.MeasureString($b[0], $b[1], (New-Object System.Drawing.SizeF([single]$anchoT, [single]100))).Height }
            $total = ($medidas | Measure-Object -Sum).Sum + 0.7 * ($bloques.Count - 1)
            $escala -= 0.05
        } while ($total -gt 41 -and $escala -gt 0.5)
        $yT = $y0 + [Math]::Max(0, (41 - $total) / 2)
        for ($k = 0; $k -lt $bloques.Count; $k++) {
            $rect = New-Object System.Drawing.RectangleF([single]$xT, [single]$yT, [single]$anchoT, [single]($medidas[$k] + 1))
            $g.DrawString($bloques[$k][0], $bloques[$k][1], $negro, $rect)
            $yT += $medidas[$k] + 0.7
        }

        # Código de barras de 62 x 9 mm (10 módulos en blanco a cada lado), centrado, y su ID debajo.
        $modulos = 20 + [int]$et.barrasModulos
        $w = 62 / $modulos
        $xB = ($LARGO - 62) / 2 + 10 * $w
        $yB = $y0 + 41 + 1.5
        $barras = Imagen-De $et.barrasBmp
        try { $g.DrawImage($barras, [single]$xB, [single]$yB, [single]($et.barrasModulos * $w), [single]9) } finally { $barras.Dispose() }
        $formato = New-Object System.Drawing.StringFormat
        $formato.Alignment = [System.Drawing.StringAlignment]::Center
        $g.DrawString($et.codigo, $fCodigo, $negro, (New-Object System.Drawing.RectangleF([single](($LARGO - 62) / 2), [single]($yB + 9), [single]62, [single]4)), $formato)

        $pag.i++
        $e.HasMorePages = $pag.i -lt $etiquetas.Count
    })

    $script:tiempos.revisar = $reloj.ElapsedMilliseconds
    $reloj.Restart()
    $doc.Print()
    $script:tiempos.enviar = $reloj.ElapsedMilliseconds
    $reloj.Restart()

    # Seguir el trabajo en la cola hasta que sale. Si la Brother reporta un problema, se cancela
    # (para que no quede trabado y salga solo cuando alguien ponga papel) y se avisa el motivo.
    $limite = (Get-Date).AddSeconds(20 + 4 * $etiquetas.Count)
    $estadoTrabajo = ''
    $estadoImpresora = ''
    while ((Get-Date) -lt $limite) {
        $trabajo = Get-PrintJob -PrinterName $datos.impresora -ErrorAction SilentlyContinue | Where-Object { $_.DocumentName -eq $doc.DocumentName } | Select-Object -First 1
        if (-not $trabajo) { $script:tiempos.imprimir = $reloj.ElapsedMilliseconds; Escribir-Resultado $true $null $null; return }
        $estadoTrabajo = [string]$trabajo.JobStatus
        $estadoImpresora = [string](Get-Printer -Name $datos.impresora).PrinterStatus
        $motivo = Motivo-DeEstado $estadoImpresora
        if (-not $motivo) { $motivo = Motivo-DeEstado $estadoTrabajo }
        if (-not $motivo) { $motivo = Motivo-Conexion $datos.impresora }
        if ($motivo) {
            $detalle = "Impresora: $estadoImpresora; trabajo: $estadoTrabajo"
            # Error sin detalle: se busca el motivo real en el monitor de estado de Brother antes de cancelar.
            if ($motivo -eq $SIN_DETALLE) {
                $monitor = Motivo-MonitorBrother
                if ($monitor) { $motivo = $monitor[0]; $detalle = "Monitor de Brother: $($monitor[1]) ($detalle)" }
            }
            Remove-PrintJob -InputObject $trabajo -ErrorAction SilentlyContinue
            Escribir-Resultado $false $motivo $detalle
            return
        }
        Start-Sleep -Milliseconds 300
    }
    # Pasó demasiado tiempo sin que salga y sin un motivo claro.
    Get-PrintJob -PrinterName $datos.impresora -ErrorAction SilentlyContinue | Where-Object { $_.DocumentName -eq $doc.DocumentName } | Remove-PrintJob -ErrorAction SilentlyContinue
    Escribir-Resultado $false $SIN_DETALLE "El trabajo no salió a tiempo. Impresora: $estadoImpresora; trabajo: $estadoTrabajo"
    return
}

if ($Servidor) {
    # Se queda abierto: cada línea que llega es un trabajo ("<Archivo><TAB><Resultado>").
    [Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
    while ($null -ne ($linea = [Console]::In.ReadLine())) {
        $partes = $linea.Split("`t")
        if ($partes.Count -ge 2) { Imprimir-Trabajo $partes[0] $partes[1] }
        [Console]::Out.WriteLine('LISTO')
        [Console]::Out.Flush()
    }
    exit 0
}

if (-not $Archivo -or -not $Resultado) { Write-Error 'Uso: imprimir-brother.ps1 <Archivo> <Resultado>  o  imprimir-brother.ps1 -Servidor'; exit 2 }
Imprimir-Trabajo $Archivo $Resultado
