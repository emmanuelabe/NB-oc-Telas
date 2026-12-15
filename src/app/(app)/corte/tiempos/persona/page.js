import Link from 'next/link';
import { requerirRol } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { SUBPROCESOS, NOMBRE_SUBPROCESO, duracionCorta } from '@/lib/trabajo';
import { atajosPeriodo, leerPeriodo } from '@/modules/reportes/llegadas';
import { reportePersona } from '@/modules/reportes/tiempos-corte';

export const metadata = { title: 'Tiempos por persona · Nauty Blue' };

/** Horas (decimal) -> "1 h 30 min". */
const enHoras = (h) => (h ? duracionCorta(h * 3600) : '—');

/** Columnas de horas por subproceso y total (encabezados y celdas). */
const CabezasTipo = () => (
  <>
    {SUBPROCESOS.map((t) => <th key={t} scope="col" className="num">{NOMBRE_SUBPROCESO[t]}</th>)}
    <th scope="col" className="num">Total</th>
  </>
);
const CeldasTipo = ({ f }) => (
  <>
    {SUBPROCESOS.map((t) => <td key={t} data-label={NOMBRE_SUBPROCESO[t]} className="num">{enHoras(f[t])}</td>)}
    <td data-label="Total" className="num"><strong>{enHoras(f.total)}</strong></td>
  </>
);

function Panel({ id, titulo, ayuda, vacio, children }) {
  return (
    <section className="panel" aria-labelledby={id} style={{ marginTop: '1rem' }}>
      <div className="panel-cabeza">
        <h2 id={id}>{titulo}</h2>
        {ayuda && <p>{ayuda}</p>}
      </div>
      {vacio ? <p className="vacio-panel">Esta persona no tiene tiempos registrados en este periodo.</p> : <div className="tabla-contenedor">{children}</div>}
    </section>
  );
}

/** Tiempos de una persona de la sala de corte: por semana, por día, por OP y cada registro. */
export default async function TiemposPersonaPage({ searchParams }) {
  await requerirRol('ADMIN', 'CORTE');
  const sp = await searchParams;
  const periodo = leerPeriodo(sp);
  const personas = await prisma.cortador.findMany({ orderBy: [{ activo: 'desc' }, { nombre: 'asc' }], select: { id: true, nombre: true, cargo: true, activo: true } });
  const id = parseInt(sp.id ?? '', 10) || personas[0]?.id || 0;
  const datos = id ? await reportePersona(id, periodo) : null;
  const consultaDe = (desde, hasta) => new URLSearchParams({ id: String(id), desde, hasta }).toString();
  const consulta = consultaDe(periodo.desde, periodo.hasta);
  const vacio = !datos || datos.registros.length === 0;

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Tiempos por persona</h1>
          <p className="ayuda" style={{ margin: 0 }}>
            Lo que trabajó cada persona: por semana, por día, por OP y cada vez que empezó y paró. <Link href={`/corte/tiempos?${new URLSearchParams({ desde: periodo.desde, hasta: periodo.hasta })}`}>← Tiempos de toda la sala</Link>
          </p>
        </div>
        {datos && (
          <div className="botones-descarga">
            <a href={`/corte/tiempos/persona/descargar?${consulta}&formato=pdf`} className="boton" download>⬇ Descargar PDF</a>
            <a href={`/corte/tiempos/persona/descargar?${consulta}`} className="boton" download>⬇ Descargar Excel</a>
          </div>
        )}
      </div>

      <form className="tarjeta filtros-reporte" method="get">
        <div className="filtros">
          <div className="campo">
            <label htmlFor="p-id">Persona</label>
            <select id="p-id" name="id" defaultValue={String(id)}>
              {personas.map((p) => <option key={p.id} value={p.id}>{p.nombre} · {p.cargo}{p.activo ? '' : ' (inactivo)'}</option>)}
            </select>
          </div>
          <div className="campo">
            <label htmlFor="p-desde">Desde</label>
            <input id="p-desde" type="date" name="desde" defaultValue={periodo.desde} required />
          </div>
          <div className="campo">
            <label htmlFor="p-hasta">Hasta</label>
            <input id="p-hasta" type="date" name="hasta" defaultValue={periodo.hasta} required />
          </div>
          <button type="submit">Ver</button>
        </div>
        <nav className="atajos-periodo" aria-label="Periodos rápidos">
          {atajosPeriodo().map((a) => {
            const activo = a.desde === periodo.desde && a.hasta === periodo.hasta;
            return (
              <Link key={a.texto} href={`/corte/tiempos/persona?${consultaDe(a.desde, a.hasta)}`} aria-current={activo ? 'true' : undefined}>
                {a.texto}
              </Link>
            );
          })}
        </nav>
      </form>

      {!datos ? (
        <p className="vacio-panel">No hay personas registradas en Cortadores.</p>
      ) : (
        <>
          <Panel
            id="p-resumen"
            titulo={`${datos.cortador.nombre} · ${datos.cortador.cargo}`}
            ayuda={`${periodo.titulo} · ${enHoras(datos.total.total)} en ${datos.total.dias} día${datos.total.dias === 1 ? '' : 's'} · promedio ${enHoras(datos.total.promedioDia)} por día · ${datos.total.ordenes} OP`}
            vacio={vacio}
          >
            <table className="tabla-apilable">
              <thead><tr><CabezasTipo /></tr></thead>
              <tbody><tr><CeldasTipo f={datos.total} /></tr></tbody>
            </table>
          </Panel>

          {!vacio && (
            <>
              <Panel id="p-semanas" titulo="Por semana" ayuda="De lunes a domingo.">
                <table className="tabla-apilable">
                  <thead><tr><th scope="col">Semana</th><CabezasTipo /><th scope="col" className="num">Días</th><th scope="col" className="num">Promedio por día</th><th scope="col" className="num">OP</th></tr></thead>
                  <tbody>
                    {datos.semanas.map((s) => (
                      <tr key={s.clave}>
                        <td data-label="Semana"><strong>{s.titulo}</strong><br /><span className="ayuda">{s.rango}</span></td>
                        <CeldasTipo f={s} />
                        <td data-label="Días" className="num">{s.dias}</td>
                        <td data-label="Promedio por día" className="num">{enHoras(s.promedioDia)}</td>
                        <td data-label="OP" className="num">{s.ordenes}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Panel>

              <Panel id="p-dias" titulo="Por día" ayuda="Con la hora en que empezó la primera tarea y terminó la última.">
                <table className="tabla-apilable">
                  <thead><tr><th scope="col">Día</th><th scope="col">Empezó</th><th scope="col">Terminó</th><CabezasTipo /><th scope="col" className="num">OP</th></tr></thead>
                  <tbody>
                    {datos.dias.map((d) => (
                      <tr key={d.clave}>
                        <td data-label="Día" style={{ textTransform: 'capitalize' }}>{d.titulo}</td>
                        <td data-label="Empezó">{d.entrada}</td>
                        <td data-label="Terminó">{d.salida}</td>
                        <CeldasTipo f={d} />
                        <td data-label="OP" className="num">{d.ordenes}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Panel>

              <Panel id="p-ordenes" titulo="Por OP" ayuda="Solo el tiempo de esta persona en cada orden.">
                <table className="tabla-apilable">
                  <thead><tr><th scope="col">OP</th><CabezasTipo /><th scope="col" className="num">Días</th></tr></thead>
                  <tbody>
                    {datos.ordenes.map((o) => (
                      <tr key={o.clave}>
                        <td data-label="OP">
                          <Link href={`/corte/trabajo/${o.id}`}>{o.titulo}</Link>
                          <br /><span className="ayuda">{o.primerDia === o.ultimoDia ? o.primerDia : `${o.primerDia} al ${o.ultimoDia}`}</span>
                        </td>
                        <CeldasTipo f={o} />
                        <td data-label="Días" className="num">{o.dias}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Panel>

              <Panel id="p-registros" titulo="Registros" ayuda="Cada vez que empezó y paró.">
                <table className="tabla-apilable">
                  <thead><tr><th scope="col">Día</th><th scope="col">Empezó</th><th scope="col">Paró</th><th scope="col">OP</th><th scope="col">Subproceso</th><th scope="col" className="num">Tiempo</th><th scope="col">Por qué paró</th></tr></thead>
                  <tbody>
                    {datos.registros.map((r, i) => (
                      <tr key={i}>
                        <td data-label="Día" style={{ textTransform: 'capitalize' }}>{r.dia}</td>
                        <td data-label="Empezó">{r.empezo}</td>
                        <td data-label="Paró">{r.paro}</td>
                        <td data-label="OP"><Link href={`/corte/trabajo/${r.ordenId}`}>{r.op}</Link></td>
                        <td data-label="Subproceso">{r.subproceso}</td>
                        <td data-label="Tiempo" className="num">{enHoras(r.horas)}</td>
                        <td data-label="Por qué paró">{r.cierre}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Panel>
            </>
          )}
        </>
      )}
    </>
  );
}
