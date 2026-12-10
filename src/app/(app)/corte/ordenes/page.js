import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requerirRol } from '@/lib/auth';
import { listarOrdenesCorte, opcionesBusquedaCorte } from '@/modules/ordenes-corte/service';
import { formatoNumero } from '@/lib/formato';
import { textoDiferencia, formatoDuracion, segundosTemporizador } from '@/lib/corte';
import { contarPorCerrar } from '@/modules/salidas-rollo/service';

export const metadata = { title: 'Órdenes de corte · Nauty Blue' };

export default async function OrdenesCortePage({ searchParams }) {
  await requerirRol('ADMIN', 'CORTE');
  const sp = await searchParams;
  const texto = (v) => (typeof v === 'string' ? v.trim() : '');
  // Filtros de la búsqueda (van en la dirección, así se puede compartir o volver a la búsqueda).
  // La casilla principal busca por ID (OP-REFERENCIA), OP, referencia, tela, color o descripción.
  const filtros = {
    busqueda: texto(sp?.q),
    referencia: texto(sp?.ref),
    color: texto(sp?.color),
    desde: texto(sp?.desde),
    hasta: texto(sp?.hasta),
    cortadorId: Number(texto(sp?.cortador)) || null,
    pendientes: texto(sp?.pendientes) === '1',
  };
  const hayFiltros = Object.values(filtros).some(Boolean);
  const masFiltros = Boolean(filtros.referencia || filtros.color || filtros.desde || filtros.hasta || filtros.cortadorId);
  const [ordenes, opciones, porCerrar] = await Promise.all([listarOrdenesCorte(filtros), opcionesBusquedaCorte(), contarPorCerrar()]);
  const busqueda = filtros.busqueda;
  // Si se buscó solo con la casilla principal y hay una sola orden, se abre de una con todos sus detalles.
  if (busqueda && !masFiltros && !filtros.pendientes && ordenes.length === 1) redirect(`/corte/ordenes/${ordenes[0].id}`);

  return (
    <>
      <div className="encabezado">
        <h1>Órdenes de corte</h1>
      </div>
      {porCerrar > 0 && !filtros.pendientes && (
        <div className="alerta aviso alerta-corte" role="status">
          <p>
            <strong>{porCerrar === 1 ? 'Hay 1 rollo en corte' : `Hay ${porCerrar} rollos en corte`}</strong> sin anotar cuántos metros se
            usaron. Hasta que se anote, no vuelven a bodega.
          </p>
          <Link href="/corte/ordenes?pendientes=1" className="boton">Ver esas órdenes</Link>
        </div>
      )}
      <p className="ayuda">
        Busca una orden por su ID, OP o referencia y ábrela para ver todo lo que se cortó: prendas por color y talla, trazos, tendido,
        rollos usados y tiempo. Desde ahí puedes imprimir el reporte.
      </p>

      <form className="tarjeta buscar-corte" role="search" id="buscar">
        <h2 style={{ marginTop: 0 }}>🔎 Buscar órdenes de corte</h2>
        <div className="buscar-principal">
          <label htmlFor="f-q" className="sr-only">OP o referencia</label>
          <input id="f-q" type="search" name="q" defaultValue={busqueda} placeholder="OP o referencia. Ej.: 11955-LICRA, 11955 o LICRA"
            autoComplete="off" autoFocus={!hayFiltros} />
          <button type="submit">Buscar</button>
        </div>
        {filtros.pendientes && <input type="hidden" name="pendientes" value="1" />}
        <details className="mas-filtros" open={masFiltros}>
          <summary>Más filtros (referencia, color, fechas, cortador)</summary>
          <div className="rejilla">
            <div className="campo">
              <label htmlFor="f-ref">Referencia (tela)</label>
              <select id="f-ref" name="ref" defaultValue={filtros.referencia}>
                <option value="">Todas</option>
                {opciones.referencias.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
            <div className="campo">
              <label htmlFor="f-color">Color</label>
              <input id="f-color" name="color" defaultValue={filtros.color} list="f-colores" placeholder="Ej.: Azul" autoComplete="off" />
              <datalist id="f-colores">{opciones.colores.map((c) => <option key={c} value={c} />)}</datalist>
            </div>
            <div className="campo">
              <label htmlFor="f-desde">Fecha desde</label>
              <input id="f-desde" name="desde" type="date" defaultValue={filtros.desde} />
            </div>
            <div className="campo">
              <label htmlFor="f-hasta">Fecha hasta</label>
              <input id="f-hasta" name="hasta" type="date" defaultValue={filtros.hasta} />
            </div>
            <div className="campo">
              <label htmlFor="f-cortador">Cortador</label>
              <select id="f-cortador" name="cortador" defaultValue={filtros.cortadorId ?? ''}>
                <option value="">Todos</option>
                {opciones.cortadores.map((c) => (
                  <option key={c.id} value={c.id}>{c.nombre}{c.activo ? '' : ' (inactivo)'}</option>
                ))}
              </select>
            </div>
          </div>
        </details>
        <div style={{ display: 'flex', gap: '.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
          {filtros.pendientes && <span className="etiqueta PENDIENTE">Solo órdenes con rollos sin anotar</span>}
          {hayFiltros && <Link href="/corte/ordenes">Limpiar filtros</Link>}
          <span className="nota">
            {hayFiltros
              ? `${ordenes.length} orden${ordenes.length === 1 ? '' : 'es'} encontrada${ordenes.length === 1 ? '' : 's'}`
              : `${ordenes.length} orden${ordenes.length === 1 ? '' : 'es'} en total`}
            {ordenes.length >= 300 ? ' (se muestran las 300 más recientes)' : ''}
          </span>
        </div>
      </form>

      <div className="tarjeta tabla-contenedor" style={{ padding: 0 }}>
        {ordenes.length === 0 ? (
          <p className="vacio">
            {filtros.pendientes && !busqueda && !masFiltros
              ? 'No hay rollos en corte sin anotar. Todo lo que se usó ya está anotado.'
              : hayFiltros
                ? 'Ninguna orden coincide con la búsqueda.'
                : 'Aún no hay órdenes de corte. Crea la primera en Corte → Nueva orden.'}
          </p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Fecha</th>
                <th>Descripción / tela</th>
                <th className="num">Prendas</th>
                <th className="num">Metros tela</th>
                <th className="num">Extendidos</th>
                <th>Sobrante / faltante</th>
                <th>Cortadores</th>
                <th className="num">Tiempo</th>
              </tr>
            </thead>
            <tbody>
              {ordenes.map((o) => (
                <tr key={o.id}>
                  <td data-label="ID" className="celda-titulo">
                    <Link href={`/corte/ordenes/${o.id}`}><strong>{o.codigo}</strong></Link>
                    {o.porAnotar > 0 && (
                      <div className="nota texto-aviso">{o.porAnotar === 1 ? '1 rollo sin anotar' : `${o.porAnotar} rollos sin anotar`}</div>
                    )}
                  </td>
                  <td data-label="Fecha">{o.fecha}</td>
                  <td data-label="Descripción">
                    {o.descripcion || '—'}
                    {o.tela && <div className="nota">{o.tela}</div>}
                  </td>
                  <td data-label="Prendas" className="num">{formatoNumero(o.prendas)}</td>
                  <td data-label="Metros tela" className="num">{formatoNumero(o.resumen.metros)}</td>
                  <td data-label="Extendidos" className="num">{formatoNumero(o.resumen.extendidos)}</td>
                  <td data-label="Sobrante / faltante" className={o.resumen.diferencia > 0 ? 'texto-error' : ''}>
                    {o.tendidos.length ? textoDiferencia(o.resumen.diferencia, formatoNumero) : '—'}
                  </td>
                  <td data-label="Cortadores">{o.cortadores.length ? o.cortadores.map((c) => c.nombre).join(', ') : '—'}</td>
                  <td data-label="Tiempo" className="num">
                    {formatoDuracion(segundosTemporizador(o.tiempoSegundos, o.cronometroDesde))}
                    {o.cronometroDesde && <div className="nota">corriendo</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
