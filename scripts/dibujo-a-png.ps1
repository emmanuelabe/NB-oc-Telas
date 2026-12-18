# Convierte los dibujos de las fichas técnicas (EMF, WMF o BMP que Diseño pega en el Excel) a PNG, con
# el dibujante de Windows (System.Drawing). Lo usa el agente de fichas: queda abierto y recibe por la
# entrada una línea por dibujo:   <archivo de entrada>|<archivo PNG de salida>|<ancho máximo en px>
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
        $img = [System.Drawing.Image]::FromFile($entrada)
        try {
            # Tamaño: el del dibujo, llevado a un ancho máximo (los EMF suelen venir enormes o diminutos).
            $ancho = [double]$img.Width; $alto = [double]$img.Height
            if ($ancho -le 0 -or $alto -le 0) { throw 'dibujo sin tamaño' }
            $escala = $maximo / [Math]::Max($ancho, $alto)
            $w = [int][Math]::Max(1, [Math]::Round($ancho * $escala))
            $h = [int][Math]::Max(1, [Math]::Round($alto * $escala))
            $bmp = New-Object System.Drawing.Bitmap $w, $h
            try {
                $g = [System.Drawing.Graphics]::FromImage($bmp)
                $g.Clear([System.Drawing.Color]::White)
                $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
                $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
                $g.DrawImage($img, 0, 0, $w, $h)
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
