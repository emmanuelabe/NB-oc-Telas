import Link from 'next/link';
import { requerirRol } from '@/lib/auth';
import { formatoFechaHora } from '@/lib/formato';
import { formatoDuracion } from '@/lib/corte';
import { ESTADOS_TRABAJO } from '@/lib/trabajo';
import { buscarFichas } from '@/modules/ordenes-trabajo/service';

export const metadata = { title: 'Buscar fichas técnicas · Nauty Blue' };

const ESTADOS_FILTRO = ['FINALIZADA', 'EN_PROCESO', 'PENDIENTE', 'HISTORICA'];
const TEXTO_FILTRO = { FINALIZADA: 'Finalizadas', EN_PROCESO: 'En proceso', PENDIENTE: 'Pendientes', HISTORICA: 'Históricas (Diseño)' };
const fechaCorta = (texto) => (texto ? texto.split('-').reverse().join('/') : '—');

/**
 * Buscador de fichas técnicas / órdenes de trabajo por OP o referencia, con lo que llenó Corte. Desde
 * aquí se abre la ficha para imprimir (o descargar en PDF y Excel), la orden y su hoja de corte.
 */
export default async function BuscarFichasPage({ searchParams }) {
  await requerirRol('ADMIN', 'CORTE');
  const sp = await searchParams;
  const busqueda = typeof sp?.q === 'string' ? sp.q.trim().slice(0, 60) : '';
  const estado = ESTADOS_FILTRO.includes(sp?.estado) ? sp.estado : '';
  const { total, fichas } = await buscarFichas({ busqueda, estado });
  const enlace = (e) => {
    const p = new URLSearchParams();
    if (busqueda) p.set('q', busqueda);
    if (e) p.set('estado', e);
    const s = p.toString();
    return `/corte/fichas${s ? `?${s}` : ''}`;
  };

  return (
    <>
      <div className="encabezado">
        <h1>Buscar fichas técnicas</h1>
        <Link href="/corte/trabajo">Órdenes de trabajo →</Link>
      </div>
      <p className="ayuda">
        Busca una ficha técnica (orden de trabajo) por su <strong>OP</strong> o su <strong>referencia</strong>. Cada una se abre con todo lo
        que llenó Corte: unidades cortadas por talla, capas, metros extendidos, retazos, faltantes y tiempos, lista para imprimir o
        descargar en PDF y Excel.
      </p>

      <form className="tarjeta buscar-corte" role="search">
        <div className="buscar-principal">
          <label htmlFor="q-fichas" className="sr-only">OP o referencia</label>
          <input id="q-fichas" type="search" name="q" defaultValue={busqueda} placeholder="OP o referencia. Ej.: 11902 o 40348"
            autoComplete="off" autoFocus />
          {estado && <input type="hidden" name="estado" value={estado} />}
          <button type="submit">Buscar</button>
        </div>
        <div className="atajos-periodo" style={{ marginTop: 0 }}>
          <Link href={enlace('')} aria-current={!estado ? 'true' : undefined}>Todas</Link>
          {ESTADOS_FILTRO.map((e) => (
            <Link key={e} href={enlace(e)} aria-current={estado === e ? 'true' : undefined}>{TEXTO_FILTRO[e]}</Link>
          ))}
        </div>
      </form>

      <p className="nota">
        {total === 0
          ? busqueda
            ? `No hay fichas con “${busqueda}”.`
            : 'Todavía no hay fichas técnicas.'
          : `${total} ficha(s)${busqueda ? ` con “${busqueda}”` : ''}${total > fichas.length ? `; se muestran las ${fichas.length} más recientes` : ''}.`}
      </p>

      {fichas.length > 0 && (
        <div className="tarjeta" style={{ padding: 0 }}>
          <table className="tabla-apilable">
            <thead>
              <tr>
                <th>OP</th>
                <th>Referencia</th>
                <th>Fecha</th>
                <th>Descripción y telas</th>
                <th>Estado</th>
                <th className="num">Unidades cortadas</th>
                <th className="num">Tiempo total</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {fichas.map((f) => (
                <tr key={f.id}>
                  <td data-label="OP"><strong>{f.op}</strong></td>
                  <td data-label="Referencia">{f.referencia}</td>
                  <td data-label="Fecha">{fechaCorta(f.fecha)}</td>
                  <td data-label="Descripción y telas">
                    {f.descripcion || '—'}
                    {f.telas.length > 0 && <div className="nota">{f.telas.join(', ')}</div>}
                  </td>
                  <td data-label="Estado">
                    <span className={`etiqueta estado-ot ${f.estado}`}>{ESTADOS_TRABAJO[f.estado]}</span>
                    {f.finalizadaEn && <div className="nota">{formatoFechaHora(f.finalizadaEn)}</div>}
                  </td>
                  <td data-label="Unidades cortadas" className="num">{f.unidades ?? '—'}</td>
                  <td data-label="Tiempo total" className="num">{f.segundos > 0 ? formatoDuracion(f.segundos) : '—'}</td>
                  <td data-label="" className="celda-acciones-ficha">
                    <div className="acciones-fila">
                      <Link href={`/corte/trabajo/${f.id}/ficha`} className="boton pequeno">🖨 Ficha</Link>
                      <Link href={`/corte/trabajo/${f.id}`} className="boton secundario pequeno">Orden</Link>
                      {f.hoja && <Link href={`/corte/ordenes/${f.hoja.id}`} className="boton secundario pequeno">Hoja de corte</Link>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
