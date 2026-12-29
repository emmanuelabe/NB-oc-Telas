import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirRol } from '@/lib/auth';
import { formatoNumero, formatoFechaHora } from '@/lib/formato';
import {
  TALLAS_CORTE,
  totalColor,
  extendidosDe,
  sobranteFaltante,
  resumenTendido,
  textoDiferencia,
  formatoDuracion,
  segundosTemporizador,
} from '@/lib/corte';
import { obtenerOrdenCorte, hojaCerrada } from '@/modules/ordenes-corte/service';
import { tiemposDeOrdenTrabajo } from '@/modules/ordenes-trabajo/service';
import { salidasDeOrden } from '@/modules/salidas-rollo/service';
import { prendasPorTalla, tallasDeHoja } from '@/lib/tallas';
import { rollosUsados, resumenUso, trazosUsados, codigosDeTela } from '@/modules/ordenes-corte/reporte';
import { eliminarOrdenCorteAction, temporizadorAction } from '@/modules/ordenes-corte/actions';
import TemporizadorOrden from './TemporizadorOrden';
import BotonesHoja from './BotonesHoja';

export const metadata = { title: 'Orden de corte · Nauty Blue' };

const n = (v) => (v === null || v === undefined || v === '' ? '' : formatoNumero(v));
const m = (v) => (v === null || v === undefined ? '—' : `${formatoNumero(v)} m`);

const ESTADO_ROLLO = {
  bodega: <span className="etiqueta RECIBIDA">Volvió a bodega</span>,
  agotado: <span className="etiqueta ANULADA">Agotado</span>,
  corte: <span className="etiqueta PENDIENTE">En corte · falta anotar</span>,
  'sin-anotar': <span className="etiqueta PENDIENTE">Falta anotar</span>,
};

/** Vista de la orden de corte con el mismo orden de la hoja de papel (se puede imprimir). */
export default async function OrdenCortePage({ params, searchParams }) {
  await requerirRol('ADMIN', 'CORTE');
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const [o, salidas] = await Promise.all([obtenerOrdenCorte(id), salidasDeOrden(id)]);
  if (!o) notFound();
  const cerrada = await hojaCerrada(o);
  // Hoja de cierre de una orden de trabajo: cuánto duró cada subproceso y quiénes lo hicieron.
  const tiempos = o.ordenTrabajo ? await tiemposDeOrdenTrabajo(o.ordenTrabajo.id) : null;
  const noSeElimino = (await searchParams)?.aviso === 'no-eliminar';
  // Lo que se usó de cada rollo, según lo que anotaron los operarios en la orden.
  const rollos = rollosUsados(o, salidas);
  const { porAnotar, cerradas, usoTotal } = resumenUso(rollos, salidas);

  const hoja = tallasDeHoja(o.ordenTrabajo?.tallas ?? null, o.colores);
  // Total de la tabla de prendas (en la hoja de una orden de trabajo, sin contar dos veces la misma prenda).
  const totales = o.ordenTrabajo ? prendasPorTalla(o.colores) : { porTalla: hoja.porTalla, total: hoja.total ?? 0 };
  const resumen = resumenTendido(o.tendidos, o.trazos);
  // Columnas de trazos que se usan.
  const trazos = trazosUsados(o);
  // Los sesgos son opcionales: su columna sale solo si se anotaron.
  const conSesgo = o.tendidos.some((t) => Number(t.sesgo) > 0);

  return (
    <>
      <div className="encabezado no-imprimir">
        <h1>Orden de corte · {o.codigo}</h1>
        <div style={{ display: 'flex', gap: '.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <Link href={o.ordenTrabajo ? `/corte/trabajo/${o.ordenTrabajo.id}` : '/corte/fichas'}>← Volver</Link>
          {!cerrada && <Link href={`/corte/ordenes/${o.id}/editar`} className="boton">Editar</Link>}
          <BotonesHoja id={o.id} eliminar={cerrada ? null : eliminarOrdenCorteAction} />
        </div>
      </div>

      {noSeElimino && (
        <div className="alerta error no-imprimir" role="alert">
          {cerrada
            ? 'Esta hoja de corte no se puede eliminar porque ya se guardó llena.'
            : 'Esta orden no se puede eliminar porque algún rollo de esta orden ya se usó después en otra orden.'}
        </div>
      )}

      {cerrada && (
        <div className="alerta aviso no-imprimir" role="status">🔒 Esta hoja ya se guardó llena. Se puede ver, imprimir y descargar, pero no cambiar.</div>
      )}

      {o.ordenTrabajo && (
        <div className="alerta ok no-imprimir" role="status">
          Hoja de cierre de la orden de trabajo <strong>OP {o.ordenTrabajo.op} · Ref. {o.ordenTrabajo.referencia}</strong>. El tiempo y
          el personal salen de sus subprocesos. <Link href={`/corte/trabajo/${o.ordenTrabajo.id}`}>Ver la orden de trabajo</Link>
        </div>
      )}

      {porAnotar > 0 && (
        <div className="alerta aviso alerta-corte no-imprimir" role="status">
          <p>
            <strong>{porAnotar === 1 ? '1 rollo sigue en corte.' : `${porAnotar} rollos siguen en corte.`}</strong> Falta anotar cuánto se usó: hasta
            entonces no vuelven a bodega.
          </p>
          <Link href={`/corte/ordenes/${o.id}/editar#uso-rollos`} className="boton">Anotar lo usado</Link>
        </div>
      )}

      <div className="tarjeta hoja-impresa">
        {/* Encabezado del reporte impreso: datos de Dumesa y la orden. */}
        <div className="solo-imprimir">
          <div className="reporte-empresa">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/marca/logo.png" alt="Nauty Blue" />
            <div>
              <strong>DUMESA S.A.</strong>
              <span>NIT 800.178.040 · Confección de ropa para niñas · Marca Nauty Blue</span>
            </div>
            <div className="reporte-titulo">
              <strong>Reporte de orden de corte</strong>
              <span className="reporte-codigo">{o.codigo}</span>
              <span>Impreso el {formatoFechaHora(new Date())}</span>
            </div>
          </div>
        </div>
        <div className="titulo-hoja">Orden de corte</div>
        <div className="encabezado-hoja">
          <div><span>ID de la orden</span><strong>{o.codigo}</strong></div>
          <div><span>Fecha de la orden</span><strong>{o.fecha}</strong></div>
          <div><span>Creada</span><strong>{formatoFechaHora(o.creadoEn)}</strong></div>
          <div><span>Referencia</span><strong>{o.referencia}</strong></div>
          <div><span>OP</span><strong>{o.op}</strong></div>
          <div className="ancho"><span>Telas</span><strong>{o.telas.length ? o.telas.join(', ') : '—'}</strong></div>
          <div className="ancho"><span>Descripción</span><strong>{o.descripcion || '—'}</strong></div>
        </div>

        {/* Cuánto se demoró el corte (cronómetro) y quiénes cortaron. */}
        <div className="resumen-corte">
          <div>
            <span>{o.ordenTrabajo ? 'Tiempo total de la orden de trabajo (suma de sus subprocesos)' : 'Tiempo del corte'}</span>
            {o.ordenTrabajo ? (
              <strong className="no-imprimir resumen-tiempo">{formatoDuracion(tiempos ? tiempos.suma : o.tiempoSegundos)}</strong>
            ) : (
              <div className="no-imprimir">
                {cerrada ? <strong className="resumen-tiempo">{formatoDuracion(segundosTemporizador(o.tiempoSegundos, o.cronometroDesde))}</strong> : <TemporizadorOrden
                  id={o.id}
                  valor={{ tiempoSegundos: o.tiempoSegundos, cronometroDesde: o.cronometroDesde }}
                  accion={temporizadorAction}
                />}
              </div>
            )}
            {/* Al imprimir sale el tiempo como texto. */}
            <strong className="solo-imprimir resumen-tiempo">
              {formatoDuracion(tiempos ? tiempos.suma : segundosTemporizador(o.tiempoSegundos, o.cronometroDesde))}
              {!tiempos && o.cronometroDesde ? ' (corriendo)' : ''}
            </strong>
          </div>
          <div>
            <span>{o.ordenTrabajo ? 'Personal de los subprocesos' : 'Personas que cortaron'}</span>
            {o.cortadores.length ? (
              <ul>
                {o.cortadores.map((c) => (
                  <li key={c.id}><strong>{c.nombre}</strong>{c.cargo ? ` · ${c.cargo}` : ''}</li>
                ))}
              </ul>
            ) : (
              <strong>No se anotaron cortadores</strong>
            )}
          </div>
        </div>
        {tiempos && (
          <>
            <h3>Tiempos de la orden de trabajo</h3>
            <div className="tabla-hoja">
              <table>
                <thead>
                  <tr>
                    <th>Subproceso</th>
                    <th>Quiénes lo hicieron</th>
                    <th>Empezó</th>
                    <th>Terminó</th>
                    <th className="num">Duró</th>
                  </tr>
                </thead>
                <tbody>
                  {tiempos.filas.map((f) => (
                    <tr key={f.tipo}>
                      <td><strong>{f.nombre}</strong></td>
                      <td>
                        {f.personas.length
                          ? f.personas.map((p) => (
                              <div key={p.id}>
                                <strong>{p.nombre}</strong>
                                <span className="nota"> · {p.cargo ? `${p.cargo} · ` : ''}{formatoDuracion(p.segundos)}</span>
                              </div>
                            ))
                          : '—'}
                      </td>
                      <td>{f.inicio ? formatoFechaHora(f.inicio) : '—'}</td>
                      <td>{f.fin ? formatoFechaHora(f.fin) : f.inicio ? 'Sigue' : '—'}</td>
                      <td className="num">{formatoDuracion(f.segundos)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={4}><strong>Tiempo total (suma de los {tiempos.filas.length} subprocesos)</strong></td>
                    <td className="num"><strong>{formatoDuracion(tiempos.suma)}</strong></td>
                  </tr>
                  <tr>
                    <td colSpan={4}>De principio a fin (desde que empezó Trazo hasta que terminó Tiqueteo)</td>
                    <td className="num">{formatoDuracion(tiempos.principioAFin)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </>
        )}

        <div className="nota-hoja">
          <strong>Nota:</strong> si los lotes de la tela son diferentes, pedir autorización para cortar.{' '}
          {o.lotesDiferentes ? (
            <>Lotes diferentes · <strong>Autorizó: {o.autorizadoPor}</strong></>
          ) : (
            <>Lotes iguales.</>
          )}
        </div>

        <h3>Prendas por color y talla</h3>
        <div className="tabla-hoja">
          <table>
            <thead>
              <tr>
                <th>Tela</th>
                <th>Color</th>
                {TALLAS_CORTE.map((t) => <th key={t} className="num">{t}</th>)}
                <th className="num">Total</th>
                <th>Observaciones</th>
              </tr>
            </thead>
            <tbody>
              {o.colores.length === 0 && (
                <tr><td colSpan={TALLAS_CORTE.length + 4} className="nota">Sin colores registrados.</td></tr>
              )}
              {o.colores.map((c, i) => (
                <tr key={i}>
                  <td>{c.tela || '—'}</td>
                  <td>
                    <strong>{c.color || '—'}</strong>
                    {codigosDeTela(o, c) && <div className="nota">{codigosDeTela(o, c)}</div>}
                  </td>
                  {TALLAS_CORTE.map((t) => <td key={t} className="num">{n(c.tallas[t])}</td>)}
                  <td className="num"><strong>{formatoNumero(totalColor(c.tallas))}</strong></td>
                  <td>{c.observacion}</td>
                </tr>
              ))}
            </tbody>
            {o.colores.length > 1 && (
              <tfoot>
                <tr>
                  <th colSpan={2}>Total</th>
                  {TALLAS_CORTE.map((t) => <th key={t} className="num">{n(totales.porTalla[t] || '')}</th>)}
                  <th className="num">{formatoNumero(totales.total)}</th>
                  <th></th>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {o.ordenTrabajo && hoja.filas.length > 0 && (
          <>
            <h3>Proporción y total de prendas por talla</h3>
            <div className="tabla-hoja">
              <table>
                <thead>
                  <tr>
                    <th>Tallas</th>
                    {hoja.filas.map((t) => <th key={t.talla} className="num">{t.talla}</th>)}
                    <th className="num">Total</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th>Proporción</th>
                    {hoja.filas.map((t) => <td key={t.talla} className="num">{t.proporcion || '—'}</td>)}
                    <td></td>
                  </tr>
                  <tr>
                    <th>Proporción real</th>
                    {hoja.filas.map((t) => <td key={t.talla} className="num">{t.realFinal || '—'}</td>)}
                    <td></td>
                  </tr>
                  <tr>
                    <th>Total de prendas</th>
                    {hoja.filas.map((t) => <td key={t.talla} className="num"><strong>{t.total === null ? '—' : formatoNumero(t.total)}</strong></td>)}
                    <td className="num"><strong>{hoja.total === null ? '—' : formatoNumero(hoja.total)}</strong></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </>
        )}

        <h3>Trazos y tendido</h3>
        <div className="tabla-hoja">
          <table>
            <thead>
              <tr>
                <th>Tela</th>
                <th>Rollos</th>
                <th>Color</th>
                <th className="num">Metros</th>
                {trazos.map((_, k) => <th key={k} className="num">Capas T{k + 1}</th>)}
                <th className="num">Retazo</th>
                {conSesgo && <th className="num">Sesgos</th>}
                <th className="num">Total mts extendidos</th>
                <th className="num">Sobrantes / faltantes</th>
              </tr>
              <tr className="fila-trazo">
                <th colSpan={4}>Trazo (m)</th>
                {trazos.map((t, k) => <th key={k} className="num">{n(t.largo)}</th>)}
                <th colSpan={3}></th>
              </tr>
            </thead>
            <tbody>
              {o.tendidos.length === 0 && (
                <tr><td colSpan={trazos.length + 7} className="nota">Aún no se ha registrado el tendido.</td></tr>
              )}
              {o.tendidos.map((t, i) => {
                const dif = sobranteFaltante(t, o.trazos);
                return (
                  <tr key={i}>
                    <td><strong>{t.tela}</strong></td>
                    <td>
                      {t.rollos.length === 0
                        ? '—'
                        : t.rollos.map((x) => (
                            <div key={`${x.tipo}-${x.id}`} className="nota">
                              <strong>{x.codigo}</strong>
                              {x.pedido ? ` · OC ${x.pedido} · ${x.numero} de ${x.total}` : ' · sin OC'}
                              {x.metros !== null ? ` · ${formatoNumero(x.metros)} m` : ''}
                            </div>
                          ))}
                    </td>
                    <td>{t.color}</td>
                    <td className="num">{n(t.metros)}</td>
                    {trazos.map((_, k) => <td key={k} className="num">{n(t.capas[k])}</td>)}
                    <td className="num">{n(t.retazo)}</td>
                    {conSesgo && <td className="num">{n(t.sesgo)}</td>}
                    <td className="num"><strong>{formatoNumero(extendidosDe(t, o.trazos))}</strong></td>
                    <td className={`num ${dif > 0 ? 'texto-error' : ''}`}>
                      <strong>{n(dif)}</strong>
                      <div className="nota">{textoDiferencia(dif, formatoNumero)}</div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {o.tendidos.length > 0 && (
              <tfoot>
                <tr>
                  <th colSpan={3}>Total</th>
                  <th className="num">{formatoNumero(resumen.metros)}</th>
                  <th colSpan={trazos.length}></th>
                  <th className="num">{formatoNumero(resumen.retazo)}</th>
                  {conSesgo && <th className="num">{formatoNumero(resumen.sesgo)}</th>}
                  <th className="num">{formatoNumero(resumen.extendidos)}</th>
                  <th className={`num ${resumen.diferencia > 0 ? 'texto-error' : ''}`}>
                    {formatoNumero(resumen.diferencia)}
                    <div className="nota">{textoDiferencia(resumen.diferencia, formatoNumero)}</div>
                  </th>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        <div className="resumen-metros" style={{ margin: '1rem 0' }}>
          <span>Prendas: <strong>{hoja.total === null ? '—' : formatoNumero(hoja.total)}</strong></span>
          <span>Metros de tela: <strong>{formatoNumero(resumen.metros)}</strong></span>
          <span>Extendidos: <strong>{formatoNumero(resumen.extendidos)} m</strong></span>
          {o.tendidos.length > 0 && (
            <span className={resumen.diferencia > 0 ? 'texto-error' : ''}><strong>{textoDiferencia(resumen.diferencia, formatoNumero)}</strong></span>
          )}
        </div>

        <h3>Rollos usados</h3>
        {rollos.length === 0 ? (
          <p className="nota">No se usaron rollos del inventario en esta orden.</p>
        ) : (
          <>
            <div className="tabla-hoja">
              <table>
                <thead>
                  <tr>
                    <th>Rollo</th>
                    <th>Tela</th>
                    <th>Origen</th>
                    <th className="num">Tenía</th>
                    <th className="num">Se usó</th>
                    <th className="num">Quedó</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {rollos.map((r) => (
                    <tr key={r.clave}>
                      <td className="sin-partir"><strong>{r.codigo}</strong></td>
                      <td>{r.tela}</td>
                      <td className="sin-partir">{r.origen}</td>
                      <td className="num">{m(r.tenia)}</td>
                      <td className="num">{r.usados || '—'}</td>
                      <td className="num">{r.quedan === null ? '—' : m(r.quedan)}</td>
                      <td>{ESTADO_ROLLO[r.estado]}</td>
                    </tr>
                  ))}
                </tbody>
                {rollos.length > 1 && (
                  <tfoot>
                    <tr>
                      <th colSpan={3}>Total ({rollos.length} rollos)</th>
                      <th className="num">{m(usoTotal.tenia)}</th>
                      <th className="num">{m(usoTotal.usados)}</th>
                      <th className="num">{m(usoTotal.quedan)}</th>
                      <th>{porAnotar > 0 ? `${porAnotar} sin anotar` : ''}</th>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
            {cerradas.length > 0 && (
              <p className="nota">
                Según lo que anotaron los operarios, se usaron <strong>{m(usoTotal.usados)}</strong> y volvieron a bodega{' '}
                <strong>{m(usoTotal.quedan)}</strong>. Ese es el dato que vale, aunque el tendido diga otra cosa.
              </p>
            )}
          </>
        )}

        <h3>Observaciones</h3>
        <p style={{ whiteSpace: 'pre-wrap', marginTop: 0 }}>{o.observaciones || '—'}</p>

        <p className="nota">
          Registrada por {o.creadoPor ?? '—'} el {formatoFechaHora(o.creadoEn)}
          {o.actualizadoEn - o.creadoEn > 1000 ? ` · última modificación ${formatoFechaHora(o.actualizadoEn)}` : ''}
        </p>
      </div>
    </>
  );
}
