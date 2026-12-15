# Imprime etiquetas de rollos en la Brother QL-800, en el rollo continuo de 62 mm.
# Misma etiqueta de la pantalla (96 x 62 mm), cortada justo a su largo para no gastar rollo de más:
#   arriba el QR y los datos del rollo; abajo el código de barras (para la pistola) y el ID.
# Lo llama el servidor (src/modules/etiquetas/brother.js) con un JSON:
#   { impresora, etiquetas: [{ codigo, tipo, color, lineas[], qr: ["0101..."], barras: "2122..." }] }
param([Parameter(Mandatory = $true)][string]$Archivo)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$LARGO = 96   # mm, largo de cada etiqueta (lo que se corta del rollo)
$ANCHO = 62   # mm, ancho del rollo

$datos = Get-Content -LiteralPath $Archivo -Raw -Encoding UTF8 | ConvertFrom-Json
$etiquetas = @($datos.etiquetas)
if ($etiquetas.Count -eq 0) { exit 0 }

$doc = New-Object System.Drawing.Printing.PrintDocument
$doc.PrinterSettings.PrinterName = $datos.impresora
if (-not $doc.PrinterSettings.IsValid) { throw "No se encontro la impresora $($datos.impresora)" }
$doc.DocumentName = 'Etiquetas Nauty Blue'
# Tamaño en centésimas de pulgada: el driver lo toma como el largo de corte del rollo continuo.
$doc.DefaultPageSettings.PaperSize = New-Object System.Drawing.Printing.PaperSize('62mm', [int][Math]::Round($ANCHO / 0.254), [int][Math]::Round($LARGO / 0.254))
$doc.DefaultPageSettings.Landscape = $true
$doc.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins(0, 0, 0, 0)

$fCodigo = New-Object System.Drawing.Font('Arial', 8, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Point)
$negro = [System.Drawing.Brushes]::Black
$script:i = 0

$doc.add_PrintPage({
    param($s, $e)
    $g = $e.Graphics
    $g.PageUnit = [System.Drawing.GraphicsUnit]::Millimeter
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::None
    $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
    # El origen de la hoja está corrido por el margen que la impresora no alcanza a imprimir.
    $g.TranslateTransform([single](-$e.PageSettings.HardMarginX * 0.254), [single](-$e.PageSettings.HardMarginY * 0.254))

    $et = $etiquetas[$script:i]
    $alto = 41 + 1.5 + 9 + 3.5
    $y0 = 3 + (($ANCHO - 6) - $alto) / 2

    # QR de 41 mm (con 1 módulo de margen, como en pantalla).
    $filas = @($et.qr)
    $n = $filas.Count
    $m = 41 / ($n + 2)
    for ($y = 0; $y -lt $n; $y++) {
        $fila = $filas[$y]
        for ($x = 0; $x -lt $n; $x++) {
            if ($fila[$x] -eq '1') {
                $g.FillRectangle($negro, [single](3.5 + ($x + 1) * $m), [single]($y0 + ($y + 1) * $m), [single]($m + 0.02), [single]($m + 0.02))
            }
        }
    }

    # Datos a la derecha del QR, centrados en su alto.
    $xT = 3.5 + 41 + 4
    $anchoT = $LARGO - 3.5 - $xT
    # Si los datos no caben en el alto del QR (nombres largos), la letra se achica hasta que quepan.
    $textos = @(@('NAUTY BLUE', 8.5, $false), @("Tela: $($et.tipo)", 12.5, $true))
    if ($et.color) { $textos += , @("Color: $($et.color)", 10, $true) }
    foreach ($l in @($et.lineas)) { if ($l) { $textos += , @([string]$l, 8.5, $false) } }
    $escala = 1.0
    do {
        $bloques = foreach ($t in $textos) { , @($t[0], (New-Object System.Drawing.Font('Arial', [single]($t[1] * $escala), $(if ($t[2]) { [System.Drawing.FontStyle]::Bold } else { [System.Drawing.FontStyle]::Regular }), [System.Drawing.GraphicsUnit]::Point))) }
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
    $patron = [string]$et.barras
    $modulos = 20
    foreach ($c in $patron.ToCharArray()) { $modulos += [int][string]$c }
    $w = 62 / $modulos
    $xB = ($LARGO - 62) / 2 + 10 * $w
    $yB = $y0 + 41 + 1.5
    $barra = $true
    foreach ($c in $patron.ToCharArray()) {
        $ancho = [int][string]$c * $w
        if ($barra) { $g.FillRectangle($negro, [single]$xB, [single]$yB, [single]$ancho, [single]9) }
        $xB += $ancho
        $barra = -not $barra
    }
    $formato = New-Object System.Drawing.StringFormat
    $formato.Alignment = [System.Drawing.StringAlignment]::Center
    $g.DrawString($et.codigo, $fCodigo, $negro, (New-Object System.Drawing.RectangleF([single](($LARGO - 62) / 2), [single]($yB + 9), [single]62, [single]4)), $formato)

    $script:i++
    $e.HasMorePages = $script:i -lt $etiquetas.Count
})

$doc.Print()
