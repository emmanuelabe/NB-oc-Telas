import Link from 'next/link';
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
  const filtros = {
    busqueda: texto(sp?.q),
    codigo: texto(sp?.id),
    referencia: texto(sp?.ref),
    color: texto(sp?.color),
    desde: texto(sp?.desde),
    hasta: texto(sp?.hasta),
    cortadorId: Number(texto(sp?.cortador)) || null,
  };
  const hayFiltros = Object.values(filtros).some(Boolean);
  const [ordenes, opciones, porCerrar] = await Promise.all([listarOrdenesCorte(filtros), opcionesBusquedaCorte(), contarPorCerrar()]);
  const busqueda = filtros.busqueda;

  return (
    <>
      <div className="encabezado">
        <h1>Órdenes de corte</h1>
      </div>
      {porCerrar > 0 && (
        <div className="alerta aviso alerta-corte" role="status">
          <p>
            <strong>{porCerrar === 1 ? 'Hay 1 rollo por cerrar.' : `Hay ${porCerrar} rollos por cerrar.`}</strong> Salieron de bodega y falta
            anotar cuántos metros se usaron.
          </p>
          <Link href="/corte/rollos" className="boton">Cerrar rollos</Link>
        </div>
      )}
      <p className="ayuda">
        Cada orden es la hoja de corte: qué se corta por color y talla, los trazos y el tendido de cada tela, con sus metros
        extendidos y sobrantes o faltantes.
      </p>

      <form className="tarjeta buscar-corte" role="search" id="buscar">
        <h2 style={{ marginTop: 0 }}>🔎 Buscar órdenes de corte</h2>
        <div className="rejilla">
          <div className="campo">
            <label htmlFor="f-id">ID u OP</label>
            <input id="f-id" name="id" defaultValue={filtros.codigo} placeholder="Ej.: 11955-LICRA o 11955" autoComplete="off" />
          </div>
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
          <div className="campo" style={{ gridColumn: 'span 2' }}>
            <label htmlFor="f-q">Texto libre</label>
            <input id="f-q" type="search" name="q" defaultValue={busqueda} placeholder="Tela, descripción, OP…" autoComplete="off" />
          </div>
        </div>
        <div style={{ display: 'flex', gap: '.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="submit">Buscar</button>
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
            {hayFiltros ? 'Ninguna orden coincide con la búsqueda.' : 'Aún no hay órdenes de corte. Crea la primera en Corte → Nueva orden.'}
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
                  <td data-label="ID" className="celda-titulo"><Link href={`/corte/ordenes/${o.id}`}><strong>{o.codigo}</strong></Link></td>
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
