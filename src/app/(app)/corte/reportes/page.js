import Link from 'next/link';
import { requerirRol } from '@/lib/auth';
import { textoTiempo, MINUTOS } from '@/modules/reportes/comun';
import { formatoNumero, formatoFechaHora } from '@/lib/formato';
import { SUBPROCESOS, NOMBRE_SUBPROCESO, ESTADOS_TRABAJO, duracionCorta } from '@/lib/trabajo';
import { AGRUPAR, atajosCortes, leerFiltros, consultaFiltros, reporteCortes, textoDiferencia } from '@/modules/reportes/cortes';

export const metadata = { title: 'Reportes cortes · Nauty Blue' };

/** Horas (decimal) -> "1 h 30 min". */
const enHoras = (h) => (h ? duracionCorta(h * 3600) : '—');
/** Minutos -> "6 min 30 s" (nunca en decimal). */
const enMinutos = (m) => (m === null || m === undefined || m === '' ? '—' : textoTiempo(Number(m), MINUTOS));
const enMetros = (m) => (m ? `${formatoNumero(m)} m` : '—');
const enConsumo = (m) => (m ? `${new Intl.NumberFormat('es-CO', { maximumFractionDigits: 3 }).format(m)} m` : '—');
const plural = (n, uno, varios) => `${formatoNumero(n)} ${n === 1 ? uno : varios}`;

/**
 * Reportes de cortes: los 4 subprocesos, los trabajadores, los trazos y cada OP, filtrados por fechas,
 * subproceso, trabajador, OP/referencia y estado, agrupado por día, semana o mes. Para sacar costos.
 */
export default async function ReportesCortesPage({ searchParams }) {
  await requerirRol('ADMIN', 'CORTE');
  const filtros = leerFiltros(await searchParams);
  const datos = await reporteCortes(filtros);
  const { cortadoresLista, totales, grupos, subprocesos, trabajadores, ordenes, personasOrden, autorizaciones, telasOrden, tallasUsadas } = datos;
  const conHoja = ordenes.filter((o) => o.tieneHoja);
  const { periodo, agrupar } = filtros;
  const consulta = consultaFiltros(filtros);
  const nombreGrupo = AGRUPAR[agrupar];

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Reportes cortes</h1>
          <p className="ayuda" style={{ margin: 0 }}>
            Todo lo que se hizo en la sala de corte: tiempo de cada subproceso, quién hizo cada función, cuántos trazos y cuánta tela. Sale de lo que se marca en las órdenes de trabajo.
          </p>
        </div>
        <div className="botones-descarga">
          <a href={`/corte/reportes/descargar?${consulta}&formato=pdf`} className="boton" download>⬇ Descargar PDF</a>
          <a href={`/corte/reportes/descargar?${consulta}`} className="boton" download>⬇ Descargar Excel</a>
        </div>
      </div>

      <form className="tarjeta filtros-reporte" method="get">
        <div className="filtros">
          <div className="campo">
            <label htmlFor="r-desde">Desde</label>
            <input id="r-desde" type="date" name="desde" defaultValue={periodo.desde} required />
          </div>
          <div className="campo">
            <label htmlFor="r-hasta">Hasta</label>
            <input id="r-hasta" type="date" name="hasta" defaultValue={periodo.hasta} required />
          </div>
          <div className="campo">
            <label htmlFor="r-agrupar">Agrupar por</label>
            <select id="r-agrupar" name="agrupar" defaultValue={agrupar}>
              {Object.entries(AGRUPAR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div className="campo">
            <label htmlFor="r-sub">Subproceso</label>
            <select id="r-sub" name="subproceso" defaultValue={filtros.subproceso}>
              <option value="">Los 4</option>
              {SUBPROCESOS.map((t) => <option key={t} value={t}>{NOMBRE_SUBPROCESO[t]}</option>)}
            </select>
          </div>
          <div className="campo">
            <label htmlFor="r-cortador">Trabajador</label>
            <select id="r-cortador" name="cortador" defaultValue={filtros.cortadorId ?? ''}>
              <option value="">Todos</option>
              {cortadoresLista.map((c) => <option key={c.id} value={c.id}>{c.nombre}{c.activo ? '' : ' (inactivo)'}</option>)}
            </select>
          </div>
          <div className="campo">
            <label htmlFor="r-buscar">OP o referencia</label>
            <input id="r-buscar" name="buscar" defaultValue={filtros.buscar} maxLength={60} placeholder="Ej.: 11903" />
          </div>
          <div className="campo">
            <label htmlFor="r-estado">Estado</label>
            <select id="r-estado" name="estado" defaultValue={filtros.estado}>
              <option value="">En proceso y finalizadas</option>
              <option value="EN_PROCESO">{ESTADOS_TRABAJO.EN_PROCESO}</option>
              <option value="FINALIZADA">{ESTADOS_TRABAJO.FINALIZADA}</option>
            </select>
          </div>
          <button type="submit">Ver</button>
          <Link href="/corte/reportes" className="boton secundario">Quitar filtros</Link>
        </div>
        <nav className="atajos-periodo" aria-label="Periodos rápidos">
          {atajosCortes().map((a) => {
            const activo = a.desde === periodo.desde && a.hasta === periodo.hasta;
            return (
              <Link key={a.texto} href={`/corte/reportes?${consultaFiltros(filtros, { desde: a.desde, hasta: a.hasta, agrupar: a.agrupar })}`} aria-current={activo ? 'true' : undefined}>
                {a.texto}
              </Link>
            );
          })}
        </nav>
      </form>

      <section className="panel" aria-labelledby="r-resumen" style={{ marginTop: '1rem' }}>
        <div className="panel-cabeza">
          <h2 id="r-resumen">Resumen</h2>
          <p>{periodo.titulo}</p>
        </div>
        <div className="resumen-trabajo" style={{ padding: '1rem 1.25rem' }}>
          <div><span>Horas-persona</span><strong>{enHoras(totales.horasPersona)}</strong></div>
          <div><span>Personas</span><strong>{totales.personas}</strong></div>
          <div><span>OP trabajadas</span><strong>{totales.ordenes}</strong></div>
          <div><span>OP finalizadas</span><strong>{totales.finalizadas}</strong></div>
          <div><span>Trazos</span><strong>{formatoNumero(totales.trazos)}</strong></div>
          <div><span>Metros de trazo</span><strong>{enMetros(totales.metrosTrazo)}</strong></div>
          <div><span>Capas</span><strong>{formatoNumero(totales.capas)}</strong></div>
          <div><span>Metros extendidos</span><strong>{enMetros(totales.extendidos)}</strong></div>
          <div><span>Metros de tela (hojas)</span><strong>{enMetros(totales.entregados)}</strong></div>
          <div><span>Retazos</span><strong>{enMetros(totales.retazos)}</strong></div>
          <div><span>Sobrante / faltante</span><strong style={{ fontSize: '1.15rem' }}>{textoDiferencia(totales.diferencia) || '—'}</strong></div>
          <div><span>Prendas cortadas</span><strong>{formatoNumero(totales.cortadas)}</strong></div>
          <div><span>Metros por prenda</span><strong>{enConsumo(totales.consumo)}</strong></div>
          <div><span>Tela usada (rollos)</span><strong>{enMetros(totales.metrosUsados)}</strong></div>
          <div><span>Rollos fuera de orden</span><strong className={totales.fueraDeOrden ? 'texto-error' : undefined}>{totales.fueraDeOrden}</strong></div>
        </div>
      </section>

      <section className="panel" aria-labelledby="r-grupos" style={{ marginTop: '1rem' }}>
        <div className="panel-cabeza">
          <h2 id="r-grupos">Por {nombreGrupo.toLowerCase()}</h2>
          <p>Horas-persona de cada subproceso, OP trabajadas, personas y trazos. Trazos, capas, metros extendidos y prendas salen de la hoja de corte y cuentan el día en que terminó el Trazo de esa orden.</p>
        </div>
        {grupos.length === 0 ? (
          <p className="vacio-panel">No hubo trabajo registrado con estos filtros.</p>
        ) : (
          <div className="tabla-contenedor">
            <table className="tabla-apilable">
              <thead>
                <tr>
                  <th scope="col">{nombreGrupo}</th>
                  {SUBPROCESOS.map((t) => <th key={t} scope="col" className="num">{NOMBRE_SUBPROCESO[t]}</th>)}
                  <th scope="col" className="num">Total</th>
                  <th scope="col" className="num">OP</th>
                  <th scope="col" className="num">Personas</th>
                  <th scope="col" className="num">Trazos</th>
                  <th scope="col" className="num">Metros de trazo</th>
                  <th scope="col" className="num">Capas</th>
                  <th scope="col" className="num">Metros extendidos</th>
                  <th scope="col" className="num">Prendas</th>
                </tr>
              </thead>
              <tbody>
                {grupos.map((g) => (
                  <tr key={g.clave}>
                    <td data-label={nombreGrupo}>{g.nombre}</td>
                    {SUBPROCESOS.map((t) => <td key={t} data-label={NOMBRE_SUBPROCESO[t]} className="num">{enHoras(g[t])}</td>)}
                    <td data-label="Total" className="num"><strong>{enHoras(g.total)}</strong></td>
                    <td data-label="OP" className="num">{g.ordenes}</td>
                    <td data-label="Personas" className="num">{g.personas}</td>
                    <td data-label="Trazos" className="num"><strong>{g.trazos || '—'}</strong></td>
                    <td data-label="Metros de trazo" className="num">{enMetros(g.metrosTrazo)}</td>
                    <td data-label="Capas" className="num">{g.capas || '—'}</td>
                    <td data-label="Metros extendidos" className="num">{enMetros(g.extendidos)}</td>
                    <td data-label="Prendas" className="num">{g.cortadas ? formatoNumero(g.cortadas) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel" aria-labelledby="r-sub" style={{ marginTop: '1rem' }}>
        <div className="panel-cabeza">
          <h2 id="r-sub">Por subproceso</h2>
          <p>Cuántas OP, cuántas personas y quiénes. Tiempo real = el tiempo en que hubo al menos una persona trabajando; horas-persona = la suma de todos.</p>
        </div>
        <div className="tabla-contenedor">
          <table className="tabla-apilable">
            <thead>
              <tr>
                <th scope="col">Subproceso</th>
                <th scope="col" className="num">OP</th>
                <th scope="col" className="num">Trazos</th>
                <th scope="col" className="num">Personas</th>
                <th scope="col">Quiénes</th>
                <th scope="col" className="num">Horas-persona</th>
                <th scope="col" className="num">Tiempo real</th>
                <th scope="col" className="num">Promedio por OP</th>
                <th scope="col" className="num">Por prenda</th>
              </tr>
            </thead>
            <tbody>
              {subprocesos.map((s) => (
                <tr key={s.tipo}>
                  <td data-label="Subproceso"><strong>{s.nombre}</strong></td>
                  <td data-label="OP" className="num">{s.ordenes}</td>
                  <td data-label="Trazos" className="num">{s.trazos === null ? '' : s.trazos || '—'}</td>
                  <td data-label="Personas" className="num">{s.personas}</td>
                  <td data-label="Quiénes">{s.quienes || '—'}</td>
                  <td data-label="Horas-persona" className="num">{enHoras(s.horasPersona)}</td>
                  <td data-label="Tiempo real" className="num">{enHoras(s.horasReales)}</td>
                  <td data-label="Promedio por OP" className="num">{enHoras(s.promedioOrden)}</td>
                  <td data-label="Por prenda" className="num">{enMinutos(s.minPrenda)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="ayuda" style={{ margin: 0, padding: '.75rem 1.25rem' }}>Por prenda = minutos-persona por prenda, con las órdenes finalizadas.</p>
        </div>
      </section>

      <section className="panel" aria-labelledby="r-personas" style={{ marginTop: '1rem' }}>
        <div className="panel-cabeza">
          <h2 id="r-personas">Por trabajador</h2>
          <p>Lo que trabajó cada persona en cada subproceso. Toca un nombre para ver su detalle por semana, día y OP.</p>
        </div>
        {trabajadores.length === 0 ? (
          <p className="vacio-panel">No hubo trabajo registrado con estos filtros.</p>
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
                  <th scope="col" className="num">Trazos</th>
                </tr>
              </thead>
              <tbody>
                {trabajadores.map((c) => (
                  <tr key={c.id}>
                    <td data-label="Persona">
                      <Link href={`/corte/tiempos/persona?${new URLSearchParams({ id: String(c.id), desde: periodo.desde, hasta: periodo.hasta })}`}>{c.nombre}</Link>
                      <br /><span className="ayuda">{c.cargo}</span>
                    </td>
                    {SUBPROCESOS.map((t) => <td key={t} data-label={NOMBRE_SUBPROCESO[t]} className="num">{enHoras(c[t])}</td>)}
                    <td data-label="Total" className="num"><strong>{enHoras(c.total)}</strong></td>
                    <td data-label="Días" className="num">{c.dias}</td>
                    <td data-label="Promedio por día" className="num">{enHoras(c.promedioDia)}</td>
                    <td data-label="OP" className="num">{c.ordenes}</td>
                    <td data-label="Trazos" className="num">{c.trazos || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel" aria-labelledby="r-ordenes" style={{ marginTop: '1rem' }}>
        <div className="panel-cabeza">
          <h2 id="r-ordenes">Por OP</h2>
          <p>Cada orden con su tiempo completo. Debajo de cada subproceso, cuántas personas lo hicieron. Toca &quot;ver personas&quot; para saber quiénes y cuánto trabajó cada uno.</p>
        </div>
        {ordenes.length === 0 ? (
          <p className="vacio-panel">No hubo trabajo registrado con estos filtros.</p>
        ) : (
          <div className="tabla-contenedor">
            <table className="tabla-apilable">
              <thead>
                <tr>
                  <th scope="col">OP</th>
                  {SUBPROCESOS.map((t) => <th key={t} scope="col" className="num">{NOMBRE_SUBPROCESO[t]}</th>)}
                  <th scope="col" className="num">Horas-persona</th>
                  <th scope="col" className="num">Trazos</th>
                  <th scope="col" className="num">Prendas</th>
                  <th scope="col" className="num">Por prenda</th>
                  <th scope="col" className="num">Tela usada</th>
                </tr>
              </thead>
              <tbody>
                {ordenes.map((o) => {
                  const gente = personasOrden.filter((p) => p.ordenId === o.id);
                  return (
                    <tr key={o.id}>
                      <td data-label="OP" style={{ minWidth: '11rem' }}>
                        <Link href={`/corte/trabajo/${o.id}`}>{o.op} · {o.referencia}</Link>
                        <br /><span className="ayuda">{o.estado} · {plural(o.personas, 'persona', 'personas')}</span>
                        {o.fueraDeOrden > 0 && <><br /><span className="texto-error nota">⚠ {plural(o.fueraDeOrden, 'rollo', 'rollos')} fuera de la orden</span></>}
                        {gente.length > 0 && (
                          <details className="personas-op">
                            <summary>ver personas</summary>
                            <ul>
                              {gente.map((p, i) => <li key={i}><strong>{p.subproceso}:</strong> {p.nombre} · {enHoras(p.horas)}</li>)}
                            </ul>
                          </details>
                        )}
                      </td>
                      {SUBPROCESOS.map((t) => (
                        <td key={t} data-label={NOMBRE_SUBPROCESO[t]} className="num">
                          {enHoras(o[t])}
                          {o[`p_${t}`] > 0 && <><br /><span className="ayuda">{plural(o[`p_${t}`], 'persona', 'personas')}</span></>}
                        </td>
                      ))}
                      <td data-label="Horas-persona" className="num">{enHoras(o.horasPersona)}</td>
                      <td data-label="Trazos" className="num">
                        {o.tieneHoja ? o.trazos : '—'}
                        {o.tieneHoja && o.metrosTrazo > 0 && <><br /><span className="ayuda">{enMetros(o.metrosTrazo)}</span></>}
                      </td>
                      <td data-label="Prendas" className="num">
                        {o.prendas ? formatoNumero(o.prendas) : '—'}
                        {o.origenPrendas === 'Según ficha' && <><br /><span className="ayuda">según ficha</span></>}
                      </td>
                      <td data-label="Por prenda" className="num">{enMinutos(o.minPrenda)}</td>
                      <td data-label="Tela usada" className="num">
                        {enMetros(o.metrosUsados)}
                        {o.rollos > 0 && <><br /><span className="ayuda">{plural(o.rollos, 'rollo', 'rollos')}</span></>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel" aria-labelledby="r-ref" style={{ marginTop: '1rem' }}>
        <div className="panel-cabeza">
          <h2 id="r-ref">Por referencia (hoja de corte)</h2>
          <p>Lo real que se anotó en la hoja de corte de cada referencia: trazos y su largo, capas, metros extendidos, retazos, sobrante o faltante, prendas y consumo por prenda.</p>
        </div>
        {conHoja.length === 0 ? (
          <p className="vacio-panel">Ninguna orden tiene hoja de corte todavía con estos filtros.</p>
        ) : (
          <div className="tabla-contenedor">
            <table className="tabla-apilable">
              <thead>
                <tr>
                  <th scope="col">OP · referencia</th>
                  <th scope="col" className="num">Trazos</th>
                  <th scope="col">Largo de cada trazo</th>
                  <th scope="col" className="num">Capas</th>
                  <th scope="col" className="num">Metros de tela</th>
                  <th scope="col" className="num">Metros extendidos</th>
                  <th scope="col" className="num">Retazos</th>
                  <th scope="col">Sobrante / faltante</th>
                  <th scope="col" className="num">Prendas</th>
                  <th scope="col" className="num">Metros por prenda</th>
                </tr>
              </thead>
              <tbody>
                {conHoja.map((o) => (
                  <tr key={o.id}>
                    <td data-label="OP · referencia" style={{ minWidth: '10rem' }}>
                      <Link href={`/corte/trabajo/${o.id}`}>{o.op} · {o.referencia}</Link>
                      {o.descripcion && <><br /><span className="ayuda">{o.descripcion.slice(0, 60)}</span></>}
                      {o.lotesDiferentes && <><br /><span className="nota">Lotes diferentes</span></>}
                    </td>
                    <td data-label="Trazos" className="num"><strong>{o.trazos}</strong></td>
                    <td data-label="Largo de cada trazo" style={{ whiteSpace: 'nowrap' }}>{o.largos ? o.largos.split(' · ').map((l, i) => <span key={i}>{i > 0 && <br />}{l}</span>) : '—'}{o.metrosTrazo > 0 && <><br /><span className="ayuda">Total {enMetros(o.metrosTrazo)}</span></>}</td>
                    <td data-label="Capas" className="num">{o.capas || '—'}</td>
                    <td data-label="Metros de tela" className="num">{enMetros(o.entregados)}</td>
                    <td data-label="Metros extendidos" className="num">{enMetros(o.extendidos)}</td>
                    <td data-label="Retazos" className="num">{enMetros(o.retazos + o.sesgos)}</td>
                    <td data-label="Sobrante / faltante" className={o.diferencia > 0 ? 'texto-error' : undefined}>{textoDiferencia(o.diferencia) || '—'}</td>
                    <td data-label="Prendas" className="num">
                      {o.cortadas ? formatoNumero(o.cortadas) : '—'}
                      {o.prendasFicha > 0 && <><br /><span className="ayuda">ficha: {formatoNumero(o.prendasFicha)}{o.difPrendas ? ` (${o.difPrendas > 0 ? '+' : ''}${o.difPrendas})` : ''}</span></>}
                    </td>
                    <td data-label="Metros por prenda" className="num">{enConsumo(o.consumo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel" aria-labelledby="r-telas" style={{ marginTop: '1rem' }}>
        <div className="panel-cabeza">
          <h2 id="r-telas">Telas por OP</h2>
          <p>Cada tela de cada hoja de corte, con el consumo real por prenda contra el promedio de la ficha.</p>
        </div>
        {telasOrden.length === 0 ? (
          <p className="vacio-panel">Ninguna orden tiene hoja de corte todavía con estos filtros.</p>
        ) : (
          <div className="tabla-contenedor">
            <table className="tabla-apilable">
              <thead>
                <tr>
                  <th scope="col">OP</th>
                  <th scope="col">Tela</th>
                  <th scope="col" className="num">Rollos</th>
                  <th scope="col" className="num">Capas</th>
                  <th scope="col" className="num">Metros de tela</th>
                  <th scope="col" className="num">Metros extendidos</th>
                  <th scope="col" className="num">Retazos</th>
                  <th scope="col">Sobrante / faltante</th>
                  <th scope="col" className="num">Prendas</th>
                  <th scope="col" className="num">Promedio ficha</th>
                  <th scope="col" className="num">Consumo real</th>
                </tr>
              </thead>
              <tbody>
                {telasOrden.map((t, i) => (
                  <tr key={i}>
                    <td data-label="OP"><Link href={`/corte/trabajo/${t.ordenId}`}>{t.op} · {t.referencia}</Link></td>
                    <td data-label="Tela">{t.tela}{t.color ? ` · ${t.color}` : ''}{!t.enFicha && <><br /><span className="texto-error nota">No está en la ficha</span></>}</td>
                    <td data-label="Rollos" className="num">{t.rollos || '—'}</td>
                    <td data-label="Capas" className="num">{t.capas || '—'}</td>
                    <td data-label="Metros de tela" className="num">{enMetros(t.entregados)}</td>
                    <td data-label="Metros extendidos" className="num">{enMetros(t.extendidos)}</td>
                    <td data-label="Retazos" className="num">{enMetros(t.retazos)}</td>
                    <td data-label="Sobrante / faltante" className={t.diferencia > 0 ? 'texto-error' : undefined}>{textoDiferencia(t.diferencia) || '—'}</td>
                    <td data-label="Prendas" className="num">{t.prendas ? formatoNumero(t.prendas) : '—'}</td>
                    <td data-label="Promedio ficha" className="num">{t.promedioTeorico ? `${t.promedioTeorico} m` : '—'}</td>
                    <td data-label="Consumo real" className="num">{enConsumo(t.consumo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {conHoja.length > 0 && tallasUsadas.length > 0 && (
        <section className="panel" aria-labelledby="r-tallas" style={{ marginTop: '1rem' }}>
          <div className="panel-cabeza">
            <h2 id="r-tallas">Prendas por talla</h2>
            <p>Prendas cortadas de cada talla, según la hoja de corte.</p>
          </div>
          <div className="tabla-contenedor">
            <table className="tabla-apilable">
              <thead>
                <tr>
                  <th scope="col">OP</th>
                  {tallasUsadas.map((t) => <th key={t} scope="col" className="num">{t}</th>)}
                  <th scope="col" className="num">Total</th>
                </tr>
              </thead>
              <tbody>
                {conHoja.map((o) => (
                  <tr key={o.id}>
                    <td data-label="OP"><Link href={`/corte/trabajo/${o.id}`}>{o.op} · {o.referencia}</Link></td>
                    {tallasUsadas.map((t) => <td key={t} data-label={t} className="num">{o.porTalla[t] || '—'}</td>)}
                    <td data-label="Total" className="num"><strong>{formatoNumero(o.cortadas)}</strong></td>
                  </tr>
                ))}
                <tr>
                  <td data-label="OP"><strong>Total</strong></td>
                  {tallasUsadas.map((t) => <td key={t} data-label={t} className="num"><strong>{formatoNumero(conHoja.reduce((s, o) => s + o.porTalla[t], 0))}</strong></td>)}
                  <td data-label="Total" className="num"><strong>{formatoNumero(totales.cortadas)}</strong></td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="panel" aria-labelledby="r-fuera" style={{ marginTop: '1rem' }}>
        <div className="panel-cabeza">
          <h2 id="r-fuera">Rollos fuera de la orden</h2>
          <p>Rollos de una tela que no estaba en la ficha, que se usaron con la autorización del administrador de cortes.</p>
        </div>
        {autorizaciones.length === 0 ? (
          <p className="vacio-panel">No se usó ningún rollo fuera de la orden.</p>
        ) : (
          <div className="tabla-contenedor">
            <table className="tabla-apilable">
              <thead>
                <tr>
                  <th scope="col">OP</th>
                  <th scope="col">Rollo</th>
                  <th scope="col">Tela del rollo</th>
                  <th scope="col">Autorizó</th>
                  <th scope="col">Motivo</th>
                  <th scope="col">Fecha</th>
                </tr>
              </thead>
              <tbody>
                {autorizaciones.map((a, i) => (
                  <tr key={i}>
                    <td data-label="OP"><Link href={`/corte/trabajo/${a.ordenId}`}>{a.op} · {a.referencia}</Link></td>
                    <td data-label="Rollo"><strong>{a.rollo}</strong></td>
                    <td data-label="Tela del rollo">{a.tela}</td>
                    <td data-label="Autorizó">{a.nombre}<br /><span className="ayuda">C.C. {a.cedula}</span></td>
                    <td data-label="Motivo">{a.motivo || '—'}</td>
                    <td data-label="Fecha">{formatoFechaHora(a.fecha)}</td>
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
