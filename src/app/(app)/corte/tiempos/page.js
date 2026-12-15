import Link from 'next/link';
import { requerirRol } from '@/lib/auth';
import { textoTiempo, MINUTOS } from '@/modules/reportes/comun';
import { formatoNumero } from '@/lib/formato';
import { SUBPROCESOS, NOMBRE_SUBPROCESO, duracionCorta } from '@/lib/trabajo';
import { atajosPeriodo, leerPeriodo } from '@/modules/reportes/llegadas';
import { reporteTiemposCorte } from '@/modules/reportes/tiempos-corte';

export const metadata = { title: 'Tiempos de corte · Nauty Blue' };

/** Horas (decimal) -> "1 h 30 min". */
const enHoras = (h) => (h ? duracionCorta(h * 3600) : '—');
/** Minutos -> "6 min 30 s" (nunca en decimal). */
const enMinutos = (m) => (m === null || m === undefined || m === '' ? '—' : textoTiempo(Number(m), MINUTOS));

/**
 * Reporte de tiempos de la sala de corte: horas por cortador, tiempos por OP y el promedio de
 * minutos-persona por prenda. Sale de los tiempos que ya se registran en las órdenes de trabajo.
 */
export default async function TiemposCortePage({ searchParams }) {
  await requerirRol('ADMIN', 'CORTE');
  const sp = await searchParams;
  const periodo = leerPeriodo(sp);
  const { cortadores, ordenes, promedio, totales } = await reporteTiemposCorte(periodo);
  const consultaDe = (desde, hasta) => new URLSearchParams({ desde, hasta }).toString();
  const consulta = consultaDe(periodo.desde, periodo.hasta);

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Tiempos de corte</h1>
          <p className="ayuda" style={{ margin: 0 }}>
            Las horas de cada cortador, lo que tomó cada OP y cuántos minutos toma cada prenda. Sale de los tiempos que se marcan en las órdenes de trabajo.
          </p>
        </div>
        <div className="botones-descarga">
          <a href={`/corte/tiempos/descargar?${consulta}&formato=pdf`} className="boton" download>⬇ Descargar PDF</a>
          <a href={`/corte/tiempos/descargar?${consulta}`} className="boton" download>⬇ Descargar Excel</a>
        </div>
      </div>

      <form className="tarjeta filtros-reporte" method="get">
        <div className="filtros">
          <div className="campo">
            <label htmlFor="t-desde">Desde</label>
            <input id="t-desde" type="date" name="desde" defaultValue={periodo.desde} required />
          </div>
          <div className="campo">
            <label htmlFor="t-hasta">Hasta</label>
            <input id="t-hasta" type="date" name="hasta" defaultValue={periodo.hasta} required />
          </div>
          <button type="submit">Ver</button>
        </div>
        <nav className="atajos-periodo" aria-label="Periodos rápidos">
          {atajosPeriodo().map((a) => {
            const activo = a.desde === periodo.desde && a.hasta === periodo.hasta;
            return (
              <Link key={a.texto} href={`/corte/tiempos?${consultaDe(a.desde, a.hasta)}`} aria-current={activo ? 'true' : undefined}>
                {a.texto}
              </Link>
            );
          })}
        </nav>
      </form>

      <section className="panel" aria-labelledby="t-promedio" style={{ marginTop: '1rem' }}>
        <div className="panel-cabeza">
          <h2 id="t-promedio">Promedio por prenda</h2>
          <p>
            {periodo.titulo} · {totales.personas} persona{totales.personas === 1 ? '' : 's'} · {enHoras(totales.horas)} trabajadas · {totales.ordenes} OP
            {totales.finalizadas ? ` (${totales.finalizadas} finalizada${totales.finalizadas === 1 ? '' : 's'})` : ''}
          </p>
        </div>
        {promedio.ordenes === 0 ? (
          <p className="vacio-panel">Ninguna orden con prendas se finalizó con tiempo en este periodo. El promedio sale de las órdenes finalizadas.</p>
        ) : (
          <div className="tabla-contenedor">
            <table className="tabla-apilable">
              <thead>
                <tr>
                  {SUBPROCESOS.map((t) => <th key={t} scope="col" className="num">{NOMBRE_SUBPROCESO[t]}</th>)}
                  <th scope="col" className="num">Total por prenda</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  {SUBPROCESOS.map((t) => <td key={t} data-label={NOMBRE_SUBPROCESO[t]} className="num">{enMinutos(promedio.porTipo[t])}</td>)}
                  <td data-label="Total por prenda" className="num"><strong>{enMinutos(promedio.total)}</strong></td>
                </tr>
              </tbody>
            </table>
            <p className="ayuda" style={{ margin: 0, padding: '.75rem 1.25rem' }}>
              Minutos-persona por prenda, de {promedio.ordenes} orden{promedio.ordenes === 1 ? '' : 'es'} finalizada{promedio.ordenes === 1 ? '' : 's'} con {formatoNumero(promedio.prendas)} prendas. Si dos personas trabajan una hora, cuentan 2 horas.
            </p>
          </div>
        )}
      </section>

      <section className="panel" aria-labelledby="t-cortadores" style={{ marginTop: '1rem' }}>
        <div className="panel-cabeza">
          <h2 id="t-cortadores">Horas por cortador</h2>
          <p>Lo que trabajó cada persona en el periodo, por subproceso. Toca un nombre para ver su detalle por semana, día y OP.</p>
        </div>
        {cortadores.length === 0 ? (
          <p className="vacio-panel">No hubo tiempos registrados en este periodo.</p>
        ) : (
          <div className="tabla-contenedor">
            <table className="tabla-apilable">
              <thead>
                <tr>
                  <th scope="col">Persona</th>
                  {SUBPROCESOS.map((t) => <th key={t} scope="col" className="num">{NOMBRE_SUBPROCESO[t]}</th>)}
                  <th scope="col" className="num">Total</th>
                  <th scope="col" className="num">Días</th>
                  <th scope="col" className="num">Promedio por día</th>
                  <th scope="col" className="num">OP</th>
                </tr>
              </thead>
              <tbody>
                {cortadores.map((c) => (
                  <tr key={c.id}>
                    <td data-label="Persona"><Link href={`/corte/tiempos/persona?${new URLSearchParams({ id: String(c.id), desde: periodo.desde, hasta: periodo.hasta })}`}>{c.nombre}</Link><br /><span className="ayuda">{c.cargo}</span></td>
                    {SUBPROCESOS.map((t) => <td key={t} data-label={NOMBRE_SUBPROCESO[t]} className="num">{enHoras(c[t])}</td>)}
                    <td data-label="Total" className="num"><strong>{enHoras(c.total)}</strong></td>
                    <td data-label="Días" className="num">{c.dias}</td>
                    <td data-label="Promedio por día" className="num">{enHoras(c.promedioDia)}</td>
                    <td data-label="OP" className="num">{c.ordenes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel" aria-labelledby="t-ordenes" style={{ marginTop: '1rem' }}>
        <div className="panel-cabeza">
          <h2 id="t-ordenes">Tiempos por OP</h2>
          <p>Las órdenes de trabajo con tiempo en el periodo. Cada subproceso muestra su tiempo completo (si dos personas trabajan a la vez, cuenta una vez).</p>
        </div>
        {ordenes.length === 0 ? (
          <p className="vacio-panel">No hubo tiempos registrados en este periodo.</p>
        ) : (
          <div className="tabla-contenedor">
            <table className="tabla-apilable">
              <thead>
                <tr>
                  <th scope="col">OP</th>
                  {SUBPROCESOS.map((t) => <th key={t} scope="col" className="num">{NOMBRE_SUBPROCESO[t]}</th>)}
                  <th scope="col" className="num">Horas-persona</th>
                  <th scope="col" className="num">De principio a fin</th>
                  <th scope="col" className="num">Prendas</th>
                  <th scope="col" className="num">Por prenda</th>
                </tr>
              </thead>
              <tbody>
                {ordenes.map((o) => (
                  <tr key={o.id}>
                    <td data-label="OP">
                      <Link href={`/corte/trabajo/${o.id}`}>{o.op} · {o.referencia}</Link>
                      <br /><span className="ayuda">{o.estado}</span>
                    </td>
                    {SUBPROCESOS.map((t) => <td key={t} data-label={NOMBRE_SUBPROCESO[t]} className="num">{enHoras(o[t])}</td>)}
                    <td data-label="Horas-persona" className="num">{enHoras(o.horasPersona)}</td>
                    <td data-label="De principio a fin" className="num">{enHoras(o.principioAFin)}</td>
                    <td data-label="Prendas" className="num">
                      {o.prendas ? formatoNumero(o.prendas) : '—'}
                      {o.origenPrendas === 'Según ficha' && <><br /><span className="ayuda">según ficha</span></>}
                    </td>
                    <td data-label="Por prenda" className="num">{enMinutos(o.minPrenda)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
