import Link from 'next/link';
import { requerirRol } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { NOMBRE_SUBPROCESO, duracionCorta } from '@/lib/trabajo';
import { atajosPeriodo, leerPeriodo } from '@/modules/reportes/llegadas';
import { reportePersona, opsDePersona } from '@/modules/reportes/tiempos-corte';
import { esFechaValida, fechaHoy } from '@/lib/formato';

export const metadata = { title: 'Tiempos por persona · Nauty Blue' };

/** Horas (decimal) -> "1 h 30 min". */
const enHoras = (h) => (h ? duracionCorta(h * 3600) : '—');

/** Columnas de horas por subproceso y total (encabezados y celdas). */
const CabezasTipo = ({ tipos }) => (
  <>
    {tipos.map((t) => <th key={t} scope="col" className="num">{NOMBRE_SUBPROCESO[t]}</th>)}
    <th scope="col" className="num">Total</th>
  </>
);
const CeldasTipo = ({ f, tipos }) => (
  <>
    {tipos.map((t) => <td key={t} data-label={NOMBRE_SUBPROCESO[t]} className="num">{enHoras(f[t])}</td>)}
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
      {vacio ? <p className="vacio-panel">No hay tiempos registrados con esta búsqueda.</p> : <div className="tabla-contenedor">{children}</div>}
    </section>
  );
}

/** Tiempos de una persona de la sala de corte: por semana, por día, por OP y cada registro. */
export default async function TiemposPersonaPage({ searchParams }) {
  await requerirRol('ADMIN', 'CORTE');
  const sp = await searchParams;
  const texto = (v) => (typeof v === 'string' ? v.trim() : '');
  // Tres formas de buscar: por fechas (desde / hasta), por un día o por OP (en todas las fechas).
  const modo = ['dia', 'op'].includes(texto(sp.modo)) ? texto(sp.modo) : 'fechas';
  const dia = esFechaValida(texto(sp.dia)) ? texto(sp.dia) : fechaHoy();
  const op = modo === 'op' ? texto(sp.op).slice(0, 40) : '';
  const periodo = modo === 'dia' ? leerPeriodo({ desde: dia, hasta: dia }) : leerPeriodo(sp);
  const personas = await prisma.cortador.findMany({ orderBy: [{ activo: 'desc' }, { nombre: 'asc' }], select: { id: true, nombre: true, cargo: true, activo: true } });
  const id = parseInt(sp.id ?? '', 10) || personas[0]?.id || 0;
  const buscarOp = modo === 'op' && !op; // aún no se escoge la OP: se muestran las de la persona
  const [datos, opsPersona] = await Promise.all([
    id && !buscarOp ? reportePersona(id, periodo, { op }) : null,
    id && modo === 'op' ? opsDePersona(id) : [],
  ]);
  const persona = personas.find((p) => p.id === id);
  const url = (extra) => `/corte/tiempos/persona?${new URLSearchParams({ id: String(id), ...extra })}`;
  const consultaDe = (desde, hasta) => new URLSearchParams({ id: String(id), desde, hasta }).toString();
  const consulta = op ? new URLSearchParams({ id: String(id), op }).toString() : consultaDe(periodo.desde, periodo.hasta);
  const vacio = !datos || datos.registros.length === 0;
  const ayer = new Date(new Date(`${fechaHoy()}T00:00:00.000Z`).getTime() - 86400000).toISOString().slice(0, 10);
  const campoPersona = (
    <div className="campo">
      <label htmlFor="p-id">Persona</label>
      <select id="p-id" name="id" defaultValue={String(id)}>
        {personas.map((p) => <option key={p.id} value={p.id}>{p.nombre} · {p.cargo}{p.activo ? '' : ' (inactivo)'}</option>)}
      </select>
    </div>
  );

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Tiempos por persona</h1>
          <p className="ayuda" style={{ margin: 0 }}>
            Busca lo que trabajó cada persona por fechas, por un día o por OP. <Link href={`/corte/tiempos?${new URLSearchParams({ desde: periodo.desde, hasta: periodo.hasta })}`}>← Tiempos de toda la sala</Link>
          </p>
        </div>
        {datos && (
          <div className="botones-descarga">
            <a href={`/corte/tiempos/persona/descargar?${consulta}&formato=pdf`} className="boton" download>⬇ Descargar PDF</a>
            <a href={`/corte/tiempos/persona/descargar?${consulta}`} className="boton" download>⬇ Descargar Excel</a>
          </div>
        )}
      </div>

      <div className="tarjeta filtros-reporte">
        <nav className="atajos-periodo" aria-label="Cómo buscar" style={{ marginTop: 0, marginBottom: '1rem' }}>
          <span className="ayuda">Buscar por:</span>
          <Link href={url({ desde: periodo.desde, hasta: periodo.hasta })} aria-current={modo === 'fechas' ? 'true' : undefined}>📅 Fechas</Link>
          <Link href={url({ modo: 'dia', dia: modo === 'dia' ? dia : fechaHoy() })} aria-current={modo === 'dia' ? 'true' : undefined}>Un día</Link>
          <Link href={url({ modo: 'op' })} aria-current={modo === 'op' ? 'true' : undefined}>🔍 OP</Link>
        </nav>

        {modo === 'fechas' && (
          <form method="get">
            <div className="filtros">
              {campoPersona}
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
        )}

        {modo === 'dia' && (
          <form method="get">
            <input type="hidden" name="modo" value="dia" />
            <div className="filtros">
              {campoPersona}
              <div className="campo">
                <label htmlFor="p-dia">Día</label>
                <input id="p-dia" type="date" name="dia" defaultValue={dia} required />
              </div>
              <button type="submit">Ver</button>
            </div>
            <nav className="atajos-periodo" aria-label="Días rápidos">
              <Link href={url({ modo: 'dia', dia: fechaHoy() })} aria-current={dia === fechaHoy() ? 'true' : undefined}>Hoy</Link>
              <Link href={url({ modo: 'dia', dia: ayer })} aria-current={dia === ayer ? 'true' : undefined}>Ayer</Link>
            </nav>
          </form>
        )}

        {modo === 'op' && (
          <form method="get">
            <input type="hidden" name="modo" value="op" />
            <div className="filtros">
              {campoPersona}
              <div className="campo">
                <label htmlFor="p-op">OP o referencia</label>
                <input id="p-op" type="search" name="op" defaultValue={op} list="p-ops" placeholder="Ej. 11902" autoComplete="off" />
                <datalist id="p-ops">
                  {opsPersona.map((o) => <option key={`${o.op}-${o.referencia}`} value={o.op}>{`${o.op} · ${o.referencia}`}</option>)}
                </datalist>
              </div>
              <button type="submit">Buscar</button>
            </div>
            {opsPersona.length > 0 && (
              <nav className="atajos-periodo" aria-label="OP de esta persona">
                <span className="ayuda">OP en las que trabajó{persona ? ` ${persona.nombre}` : ''}:</span>
                {opsPersona.slice(0, 30).map((o) => (
                  <Link key={`${o.op}-${o.referencia}`} href={url({ modo: 'op', op: o.op })} aria-current={op === o.op ? 'true' : undefined}>
                    {o.op} · {o.referencia}
                  </Link>
                ))}
              </nav>
            )}
          </form>
        )}
      </div>

      {buscarOp ? (
        <p className="vacio-panel">{opsPersona.length ? 'Escribe la OP o toca una de la lista para ver todo el tiempo que se demoró y en qué.' : 'Esta persona todavía no tiene tiempos en ninguna OP.'}</p>
      ) : !datos ? (
        <p className="vacio-panel">No hay personas registradas en Cortadores.</p>
      ) : (
        <>
          <Panel
            id="p-resumen"
            titulo={op ? `${datos.cortador.nombre} · OP ${op}` : `${datos.cortador.nombre} · ${datos.cortador.cargo}`}
            ayuda={`${op ? 'Todas las fechas' : periodo.titulo} · ${enHoras(datos.total.total)} en ${datos.total.dias} día${datos.total.dias === 1 ? '' : 's'} · promedio ${enHoras(datos.total.promedioDia)} por día · ${datos.total.ordenes} OP`}
            vacio={vacio}
          >
            <table className="tabla-apilable">
              <thead><tr><CabezasTipo tipos={datos.tipos} /></tr></thead>
              <tbody><tr><CeldasTipo f={datos.total} tipos={datos.tipos} /></tr></tbody>
            </table>
          </Panel>

          {!vacio && (
            <>
              <Panel id="p-semanas" titulo="Por semana" ayuda="De lunes a domingo.">
                <table className="tabla-apilable">
                  <thead><tr><th scope="col">Semana</th><CabezasTipo tipos={datos.tipos} /><th scope="col" className="num">Días</th><th scope="col" className="num">Promedio por día</th><th scope="col" className="num">OP</th></tr></thead>
                  <tbody>
                    {datos.semanas.map((s) => (
                      <tr key={s.clave}>
                        <td data-label="Semana"><strong>{s.titulo}</strong><br /><span className="ayuda">{s.rango}</span></td>
                        <CeldasTipo f={s} tipos={datos.tipos} />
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
                  <thead><tr><th scope="col">Día</th><th scope="col">Empezó</th><th scope="col">Terminó</th><CabezasTipo tipos={datos.tipos} /><th scope="col" className="num">OP</th></tr></thead>
                  <tbody>
                    {datos.dias.map((d) => (
                      <tr key={d.clave}>
                        <td data-label="Día" style={{ textTransform: 'capitalize' }}>{d.titulo}</td>
                        <td data-label="Empezó">{d.entrada}</td>
                        <td data-label="Terminó">{d.salida}</td>
                        <CeldasTipo f={d} tipos={datos.tipos} />
                        <td data-label="OP" className="num">{d.ordenes}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Panel>

              <Panel id="p-ordenes" titulo="Por OP" ayuda="Solo el tiempo de esta persona en cada orden.">
                <table className="tabla-apilable">
                  <thead><tr><th scope="col">OP</th><th scope="col">Empezó</th><th scope="col">Terminó</th><CabezasTipo tipos={datos.tipos} /><th scope="col" className="num">Días</th></tr></thead>
                  <tbody>
                    {datos.ordenes.map((o) => (
                      <tr key={o.clave}>
                        <td data-label="OP">
                          <Link href={`/corte/trabajo/${o.id}`}>{o.titulo}</Link>
                        </td>
                        <td data-label="Empezó">{o.empezo}</td>
                        <td data-label="Terminó">{o.termino}</td>
                        <CeldasTipo f={o} tipos={datos.tipos} />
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
