/**
 * Etiqueta para pegar en un rollo: QR de la categoría de tela + datos en texto.
 * El SVG lo genera el servidor con la librería "qrcode" (contenido controlado por nosotros).
 */
export default function EtiquetaQR({ svg, tipo, color, lineas = [] }) {
  return (
    <div className="etiqueta-qr">
      <div className="qr qr-ampliable" data-titulo={`QR de ${tipo}${color ? ` · ${color}` : ''}`} dangerouslySetInnerHTML={{ __html: svg }} />
      <div className="datos-etiqueta">
        <div className="marca-etiqueta">Nauty Blue</div>
        <div className="nombre-etiqueta">Tela: {tipo}</div>
        {color && <div className="ref-etiqueta">Color: {color}</div>}
        {lineas.map((l) => (
          <div key={l} className="linea-etiqueta">{l}</div>
        ))}
      </div>
    </div>
  );
}
