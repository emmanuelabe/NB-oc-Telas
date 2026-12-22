import { formatoFechaHora } from '@/lib/formato';
import { quitarAvisoDisenoAction } from '@/modules/ordenes-trabajo/actions';

/** Lo que cambió: "Talla S: 40 → 60". */
function ListaCambios({ cambios }) {
  return (
    <ul className="lista-cambios">
      {cambios.map((c, i) => (
        <li key={i}>
          <strong>{c.que}</strong>
          {c.tipo ? ` (${c.tipo})` : <>: <span className="cambio-antes">{c.antes || 'en blanco'}</span> → {c.despues || 'en blanco'}</>}
        </li>
      ))}
    </ul>
  );
}

/** Aviso de que Diseño cambió el Excel con la orden ya en proceso o finalizada, hasta que Corte lo revise. */
export function AvisoDiseno({ orden, cambios }) {
  if (!orden.cambioDisenoEn) return null;
  const finalizada = orden.estado === 'FINALIZADA';
  const sinRevisar = cambios.filter((c) => c.origen === 'EXCEL' && !c.revisado);
  return (
    <div className="alerta aviso no-imprimir" role="status">
      <strong>Diseño cambió esta ficha</strong> el {formatoFechaHora(orden.cambioDisenoEn)}, con la orden ya{' '}
      {finalizada ? 'finalizada. La ficha no se cambió, porque ya se cortó con ella.' : 'en proceso. La ficha ya está actualizada: revisen si afecta lo que llevan hecho.'}
      {sinRevisar.map((c) => (
        <div key={c.id}>
          {sinRevisar.length > 1 && <div className="nota">{formatoFechaHora(c.creadoEn)}</div>}
          <ListaCambios cambios={c.cambios} />
        </div>
      ))}
      <form action={quitarAvisoDisenoAction} style={{ marginTop: '.5rem' }}>
        <input type="hidden" name="id" value={orden.id} />
        <button type="submit" className="secundario pequeno">Ya lo revisé</button>
      </form>
    </div>
  );
}

/** Todos los cambios de la ficha, con quién los hizo. */
export function HistorialFicha({ cambios }) {
  if (!cambios.length) return null;
  return (
    <details className="historial-ficha no-imprimir">
      <summary>Cambios de la ficha ({cambios.length})</summary>
      {cambios.map((c) => (
        <div key={c.id}>
          <p>
            {formatoFechaHora(c.creadoEn)} · {c.origen === 'EXCEL' ? 'Excel de Diseño' : c.usuario ?? 'En la página'}
            {!c.aplicado && ' · no se aplicó: la orden ya estaba finalizada'}
          </p>
          <ListaCambios cambios={c.cambios} />
        </div>
      ))}
    </details>
  );
}
