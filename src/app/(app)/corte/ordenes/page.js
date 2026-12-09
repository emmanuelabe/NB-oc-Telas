import Link from 'next/link';
import { requerirRol } from '@/lib/auth';
import { listarOrdenesCorte } from '@/modules/ordenes-corte/service';
import { formatoNumero } from '@/lib/formato';
import { textoDiferencia } from '@/lib/corte';

export const metadata = { title: 'Órdenes de corte · Nauty Blue' };

export default async function OrdenesCortePage({ searchParams }) {
  await requerirRol('ADMIN', 'CORTE');
  const sp = await searchParams;
  const busqueda = typeof sp?.q === 'string' ? sp.q : '';
  const ordenes = await listarOrdenesCorte({ busqueda });

  return (
    <>
      <div className="encabezado">
        <h1>Órdenes de corte</h1>
        <Link href="/corte/ordenes/nueva" className="boton">+ Nueva orden de corte</Link>
      </div>
      <p className="ayuda">
        Cada orden es la hoja de corte: qué se corta por color y talla, los trazos y el tendido de cada tela, con sus metros
        extendidos y sobrantes o faltantes.
      </p>

      <form className="tarjeta filtros" style={{ display: 'flex', gap: '.5rem', alignItems: 'center' }}>
        <input type="search" name="q" defaultValue={busqueda} placeholder="Buscar por OP, referencia, tela o descripción…" style={{ flex: 1 }} />
        <button type="submit" className="secundario">Buscar</button>
        {busqueda && <Link href="/corte/ordenes">Limpiar</Link>}
      </form>

      <div className="tarjeta tabla-contenedor" style={{ padding: 0 }}>
        {ordenes.length === 0 ? (
          <p className="vacio">
            {busqueda ? `Ninguna orden coincide con "${busqueda}".` : 'Aún no hay órdenes de corte. Crea la primera con el botón de arriba.'}
          </p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>OP</th>
                <th>Referencia</th>
                <th>Descripción / tela</th>
                <th className="num">Prendas</th>
                <th className="num">Metros tela</th>
                <th className="num">Extendidos</th>
                <th>Sobrante / faltante</th>
                <th>Cortadores</th>
              </tr>
            </thead>
            <tbody>
              {ordenes.map((o) => (
                <tr key={o.id}>
                  <td data-label="Fecha">{o.fecha}</td>
                  <td data-label="OP" className="celda-titulo"><Link href={`/corte/ordenes/${o.id}`}><strong>{o.op}</strong></Link></td>
                  <td data-label="Referencia">{o.referencia}</td>
                  <td data-label="Descripción">
                    {o.descripcion || '—'}
                    {(o.tela || o.color) && <div className="nota">{[o.tela, o.color].filter(Boolean).join(' · ')}</div>}
                  </td>
                  <td data-label="Prendas" className="num">{formatoNumero(o.prendas)}</td>
                  <td data-label="Metros tela" className="num">{formatoNumero(o.resumen.metros)}</td>
                  <td data-label="Extendidos" className="num">{formatoNumero(o.resumen.extendidos)}</td>
                  <td data-label="Sobrante / faltante" className={o.resumen.diferencia > 0 ? 'texto-error' : ''}>
                    {o.tendidos.length ? textoDiferencia(o.resumen.diferencia, formatoNumero) : '—'}
                  </td>
                  <td data-label="Cortadores">{o.cortadores.length ? o.cortadores.map((c) => c.nombre).join(', ') : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
