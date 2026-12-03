import Link from 'next/link';
import { notFound } from 'next/navigation';
import { obtenerOrden } from '@/modules/ordenes-compra/service';
import { cambiarEstadoAction } from '@/modules/ordenes-compra/actions';
import { formatoMoneda, formatoNumero, ESTADOS_ORDEN } from '@/lib/formato';

export default async function DetalleOrdenPage({ params }) {
  const { id } = await params;
  const idNumero = Number(id);
  if (!Number.isInteger(idNumero) || idNumero <= 0) notFound();

  const orden = await obtenerOrden(idNumero);
  if (!orden) notFound();

  const accionEstado = cambiarEstadoAction.bind(null, orden.id);

  return (
    <>
      <div className="encabezado">
        <h1>
          {orden.numero} <span className={`etiqueta ${orden.estado}`}>{ESTADOS_ORDEN[orden.estado]}</span>
        </h1>
        <Link href="/ordenes">← Volver al listado</Link>
      </div>

      <div className="tarjeta rejilla">
        <div>
          <label>Proveedor</label>
          <div>{orden.proveedor.nombre}</div>
          <div style={{ color: 'var(--gris)', fontSize: '.85rem' }}>
            {[orden.proveedor.telefono, orden.proveedor.correo].filter(Boolean).join(' · ')}
          </div>
        </div>
        <div>
          <label>Fecha de la orden</label>
          <div>{orden.fecha}</div>
        </div>
        <div>
          <label>Fecha programada</label>
          <div>{orden.fechaProgramada ?? '—'}</div>
        </div>
        <div>
          <label>Valor total a pagar</label>
          <div style={{ fontSize: '1.2rem', fontWeight: 700 }}>{formatoMoneda(orden.valorTotal)}</div>
        </div>
        <div>
          <label>Cambiar estado</label>
          <form action={accionEstado} style={{ display: 'flex', gap: '.5rem' }}>
            <select name="estado" defaultValue={orden.estado}>
              {Object.entries(ESTADOS_ORDEN).map(([valor, texto]) => (
                <option key={valor} value={valor}>{texto}</option>
              ))}
            </select>
            <button type="submit" className="pequeno">Actualizar</button>
          </form>
        </div>
        {orden.observaciones && (
          <div style={{ gridColumn: '1 / -1' }}>
            <label>Observaciones</label>
            <div style={{ whiteSpace: 'pre-wrap' }}>{orden.observaciones}</div>
          </div>
        )}
      </div>

      <div className="tarjeta tabla-contenedor" style={{ padding: 0 }}>
        <table>
          <thead>
            <tr>
              <th>Foto</th>
              <th>Referencia</th>
              <th>Tela</th>
              <th className="num">Metraje (m)</th>
              <th className="num">Precio / m</th>
            </tr>
          </thead>
          <tbody>
            {orden.detalles.map((d) => (
              <tr key={d.id}>
                <td>
                  {d.fotoUrl ? (
                    <a href={d.fotoUrl} target="_blank" rel="noreferrer">
                      <img src={d.fotoUrl} alt={d.nombre} className="miniatura" />
                    </a>
                  ) : (
                    <div className="sin-foto">Sin foto</div>
                  )}
                </td>
                <td><strong>{d.referencia}</strong></td>
                <td>{d.nombre}</td>
                <td className="num">{formatoNumero(d.metraje)}</td>
                <td className="num">{formatoMoneda(d.precioUnitario)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
