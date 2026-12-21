import { formatoNumero } from '@/lib/formato';

/**
 * Líneas de la etiqueta de un rollo del inventario (de rollosRegistrados). Si el rollo o su tela
 * tienen ubicación (ej. la del inventario del Drive), se muestra: es solo informativa.
 */
export const lineasEtiquetaRollo = (r, ubicacionTela = null) => [
  r.rollo ? `ID ${r.codigo} · rollo ${r.rollo} de ${r.totalRollos}` : `ID ${r.codigo}`,
  r.saldo !== null ? `${formatoNumero(r.saldo)} m` : 'Sin metros',
  r.numero ? `OC ${r.numero}` : 'Sin OC',
  ...((r.ubicacion || ubicacionTela) ? [`Ubic. ${r.ubicacion || ubicacionTela}`] : []),
];

/**
 * Etiqueta para pegar en un rollo: QR del rollo + datos en texto y, abajo, su código de barras
 * (para la pistola lectora, que no lee QR). Los dos códigos hacen lo mismo al escanearlos.
 * Los SVG los genera el servidor (contenido controlado por nosotros). Sin svg/barras sale la etiqueta
 * sin los dibujos: el visor los pone (así la tabla del inventario no repite cada QR dos veces).
 * Al tocar el QR o el código de barras, el visor muestra la etiqueta completa en grande.
 */
export default function EtiquetaQR({ svg, barras, codigo, tipo, color, lineas = [] }) {
  return (
    <div
      className="etiqueta-qr"
      // Datos para imprimir directo en la Brother (el servidor redibuja la etiqueta con ellos).
      data-codigo={codigo || undefined}
      data-tipo={tipo}
      data-color={color || ''}
      data-lineas={JSON.stringify(lineas)}
    >
      <div className="fila-etiqueta">
        <div className="qr qr-ampliable" data-titulo={`QR de ${tipo}${color ? ` · ${color}` : ''}`} dangerouslySetInnerHTML={{ __html: svg ?? '' }} />
        <div className="datos-etiqueta">
          <div className="marca-etiqueta">Nauty Blue</div>
          <div className="nombre-etiqueta">Tela: {tipo}</div>
          {color && <div className="ref-etiqueta">Color: {color}</div>}
          {lineas.map((l) => (
            <div key={l} className="linea-etiqueta">{l}</div>
          ))}
        </div>
      </div>
      {(barras || codigo) && (
        <div className="barras-etiqueta qr-ampliable" data-titulo={`QR de ${tipo}${color ? ` · ${color}` : ''}`}>
          <div className="barras" dangerouslySetInnerHTML={{ __html: barras ?? '' }} />
          {codigo && <span>{codigo}</span>}
        </div>
      )}
    </div>
  );
}
