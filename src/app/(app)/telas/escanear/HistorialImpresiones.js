import { formatoFechaHora } from '@/lib/formato';

/** Una impresión de etiquetas: quién, cuándo, desde dónde, qué rollos y (si falló) el motivo. */
function Fila({ i }) {
  return (
    <li>
      <span>
        <strong>{i.ok ? '✓' : '⚠'} {i.cantidad} etiqueta{i.cantidad === 1 ? '' : 's'}</strong>
        {i.rollos && ` · ${i.rollos}`}
        {i.ordenes && ` · OC ${i.ordenes}`}
        <span className="nota" style={{ display: 'block' }}>
          {formatoFechaHora(i.fecha)} · pidió {i.usuario} desde {i.equipo} · {i.impresora}
        </span>
        {!i.ok && (
          <span className="texto-error" style={{ display: 'block' }}>
            {i.motivo}
            {i.detalle && (
              <details className="nota">
                <summary>Detalle técnico</summary>
                {i.detalle}
              </details>
            )}
          </span>
        )}
      </span>
    </li>
  );
}

/** Historial de impresiones en la Brother y, aparte, solo los errores (Telas → Escáner). */
export default function HistorialImpresiones({ impresiones, errores }) {
  return (
    <>
      <details className="tarjeta historial-escaneos">
        <summary>Historial de impresiones de etiquetas ({impresiones.length})</summary>
        {impresiones.length ? (
          <ul className="lista-ingresos">{impresiones.map((i) => <Fila key={i.id} i={i} />)}</ul>
        ) : (
          <p className="nota">Todavía no se han impreso etiquetas en la Brother.</p>
        )}
      </details>
      <details className="tarjeta historial-escaneos">
        <summary>Errores de impresión ({errores.length})</summary>
        {errores.length ? (
          <ul className="lista-ingresos">{errores.map((i) => <Fila key={i.id} i={i} />)}</ul>
        ) : (
          <p className="nota">Sin errores de impresión.</p>
        )}
      </details>
    </>
  );
}
