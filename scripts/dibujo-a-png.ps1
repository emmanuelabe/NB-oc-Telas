# Convierte los dibujos de las fichas técnicas (EMF, WMF o BMP que Diseño pega en el Excel) a PNG, con
# el dibujante de Windows (System.Drawing). Lo usa el agente de fichas: queda abierto y recibe por la
# entrada una línea por dibujo:   <archivo de entrada>|<archivo PNG de salida>|<ancho máximo en px>
#   [|<recorte izq.>|<arriba>|<der.>|<abajo> (fracciones, como Excel)|<ancho/alto como se ve en la hoja, 0 = el del dibujo>]
# y responde una línea por cada uno:   ok   o   error: <motivo>
Add-Type -AssemblyName System.Drawing
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

while ($true) {
    $linea = [Console]::In.ReadLine()
    if ($null -eq $linea) { break }
    $linea = $linea.Trim()
    if ($linea -eq '') { continue }
    try {
        $partes = $linea.Split('|')
        $entrada = $partes[0]; $salida = $partes[1]; $maximo = [int]$partes[2]
        $inv = [System.Globalization.CultureInfo]::InvariantCulture
        $num = { param($i) if ($partes.Length -gt $i -and $partes[$i] -ne '') { [double]::Parse($partes[$i], $inv) } else { 0.0 } }
        $rIzq = & $num 3; $rArr = & $num 4; $rDer = & $num 5; $rAba = & $num 6; $prop = & $num 7
        $img = [System.Drawing.Image]::FromFile($entrada)
        try {
            # Marco del dibujo: en los EMF no siempre empieza en (0,0).
            $unidad = [System.Drawing.GraphicsUnit]::Pixel
            $marco = $img.GetBounds([ref]$unidad)
            $ox = [double]$marco.X; $oy = [double]$marco.Y
            $ancho = [double]$marco.Width; $alto = [double]$marco.Height
            if ($ancho -le 0 -or $alto -le 0) { throw 'dibujo sin tamaño' }
            # Parte visible: la imagen menos el recorte que se le hizo en Excel.
            $sx = $ox + $ancho * $rIzq; $sy = $oy + $alto * $rArr
            $sw = $ancho * (1 - $rIzq - $rDer); $sh = $alto * (1 - $rArr - $rAba)
            if ($sw -le 1 -or $sh -le 1) { $sx = $ox; $sy = $oy; $sw = $ancho; $sh = $alto }
            # Forma: la que tiene la figura en la hoja (si se estiró en Excel, así se ve en la ficha).
            if ($prop -le 0.05 -or $prop -gt 20) { $prop = $sw / $sh }
            if ($prop -ge 1) { $w = $maximo; $h = [Math]::Round($maximo / $prop) } else { $h = $maximo; $w = [Math]::Round($maximo * $prop) }
            $w = [int][Math]::Max(1, $w); $h = [int][Math]::Max(1, $h)
            $bmp = New-Object System.Drawing.Bitmap $w, $h
            try {
                $g = [System.Drawing.Graphics]::FromImage($bmp)
                $g.Clear([System.Drawing.Color]::White)
                $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
                $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
                $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
                $destino = New-Object System.Drawing.Rectangle 0, 0, $w, $h
                $g.DrawImage($img, $destino, [single]$sx, [single]$sy, [single]$sw, [single]$sh, [System.Drawing.GraphicsUnit]::Pixel)
                $g.Dispose()
                $bmp.Save($salida, [System.Drawing.Imaging.ImageFormat]::Png)
            } finally { $bmp.Dispose() }
        } finally { $img.Dispose() }
        [Console]::Out.WriteLine('ok')
    } catch {
        [Console]::Out.WriteLine('error: ' + ($_.Exception.Message -replace '[\r\n]+', ' '))
    }
    [Console]::Out.Flush()
}
