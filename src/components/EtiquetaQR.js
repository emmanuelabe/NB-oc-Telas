/**
 * Etiqueta para pegar en un rollo: QR del rollo + datos en texto y, abajo, su código de barras
 * (para la pistola lectora, que no lee QR). Los dos códigos hacen lo mismo al escanearlos.
 * Los SVG los genera el servidor (contenido controlado por nosotros).
 */
export default function EtiquetaQR({ svg, barras, codigo, tipo, color, lineas = [] }) {
  return (
    <div className="etiqueta-qr">
      <div className="fila-etiqueta">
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
      {barras && (
        <div className="barras-etiqueta qr-ampliable" data-titulo={`QR de ${tipo}${color ? ` · ${color}` : ''}`}>
          <div className="barras" dangerouslySetInnerHTML={{ __html: barras }} />
          {codigo && <span>{codigo}</span>}
        </div>
      )}
    </div>
  );
}
