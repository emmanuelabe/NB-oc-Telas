import Link from 'next/link';
import { formatoNumero } from '@/lib/formato';
import { TEXTO_STOCK } from '@/lib/stock-tela';

const metros = (n) => `${formatoNumero(n)} m`;

/** ¿Hay tela para esta orden? Cada tela de la ficha con lo que hay en bodega y lo que pide. */
export default function TelaEnBodega({ filas }) {
  const prendas = filas[0]?.prendas ?? 0;
  const sinStock = filas.filter((f) => f.estado === 'SIN_STOCK');
  const falta = filas.filter((f) => f.estado === 'FALTA');
  return (
    <div className="tarjeta" id="tela-bodega">
      <h2 style={{ marginTop: 0 }}>Tela en bodega</h2>
      {sinStock.length > 0 && (
        <div className="alerta error" role="alert">
          <strong>No hay stock en bodega</strong> de {sinStock.map((f) => [f.tela, f.color].filter(Boolean).join(' · ')).join(', ')}.
        </div>
      )}
      {!sinStock.length && falta.length > 0 && (
        <div className="alerta aviso" role="alert">
          <strong>La tela no alcanza</strong> para {falta.map((f) => [f.tela, f.color].filter(Boolean).join(' · ')).join(', ')}.
        </div>
      )}
      <table className="tabla-apilable">
        <thead>
          <tr>
            <th>Tela de la ficha</th>
            <th>En bodega</th>
            <th className="num">Necesita (aprox.)</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f, i) => (
            <tr key={i}>
              <td data-label="Tela">
                <strong>{f.tela}</strong>
                {f.color && <span className="nota"> · {f.color}</span>}
              </td>
              <td data-label="En bodega">
                {!f.enBodega ? (
                  '—'
                ) : (
                  <>
                    {metros(f.enBodega.metros)}
                    {f.enBodega.rollos > 0 && <span className="nota"> · {f.enBodega.rollos} rollo(s) con QR</span>}
                    <div className="nota">
                      {f.enBodega.referencia}
                      {f.enBodega.color ? ` · ${f.enBodega.color}` : f.enBodega.todosLosColores ? ' (todos los colores)' : ''}
                    </div>
                  </>
                )}
              </td>
              <td data-label="Necesita" className="num">
                {f.necesita !== null ? metros(f.necesita) : <span className="nota">Sin promedio teórico</span>}
              </td>
              <td data-label="Estado">
                <span className={`etiqueta stock ${f.estado}`}>
                  {f.estado === 'FALTA' ? `Faltan ${metros(f.faltan)}` : TEXTO_STOCK[f.estado]}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="nota" style={{ marginBottom: 0 }}>
        En bodega: los rollos con QR que no están en corte más el saldo sin QR, como en{' '}
        <Link href="/telas">Inventario de telas</Link>. Necesita = promedio teórico de la ficha ×{' '}
        {prendas ? `${formatoNumero(prendas)} prendas de la proporción` : 'las prendas de la proporción (la ficha no la trae)'}.
      </p>
    </div>
  );
}
