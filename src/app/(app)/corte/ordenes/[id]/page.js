import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirRol } from '@/lib/auth';
import { formatoNumero, formatoFechaHora } from '@/lib/formato';
import {
  TALLAS_CORTE,
  totalColor,
  totalesPorTalla,
  metrosExtendidos,
  sobranteFaltante,
  resumenTendido,
  textoDiferencia,
  formatoDuracion,
  segundosTemporizador,
} from '@/lib/corte';
import { obtenerOrdenCorte } from '@/modules/ordenes-corte/service';
import { eliminarOrdenCorteAction, temporizadorAction } from '@/modules/ordenes-corte/actions';
import TemporizadorOrden from './TemporizadorOrden';
import BotonesHoja from './BotonesHoja';

export const metadata = { title: 'Orden de corte · Nauty Blue' };

const n = (v) => (v === null || v === undefined || v === '' ? '' : formatoNumero(v));

/** Vista de la orden de corte con el mismo orden de la hoja de papel (se puede imprimir). */
export default async function OrdenCortePage({ params }) {
  await requerirRol('ADMIN', 'CORTE');
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const o = await obtenerOrdenCorte(id);
  if (!o) notFound();

  const totales = totalesPorTalla(o.colores);
  const resumen = resumenTendido(o.tendidos, o.trazos);
  // Columnas de trazos que se usan.
  const usados = Math.max(
    1,
    ...o.trazos.map((t, i) => (t.largo || t.espigas ? i + 1 : 0)),
    ...o.tendidos.map((t) => Math.max(0, ...t.capas.map((c, i) => (c ? i + 1 : 0)))),
  );
  const trazos = o.trazos.slice(0, usados);

  return (
    <>
      <div className="encabezado no-imprimir">
        <h1>Orden de corte · {o.codigo}</h1>
        <div style={{ display: 'flex', gap: '.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <Link href="/corte/ordenes">← Volver</Link>
          <Link href={`/corte/ordenes/${o.id}/editar`} className="boton">Editar</Link>
          <BotonesHoja id={o.id} eliminar={eliminarOrdenCorteAction} />
        </div>
      </div>

      <div className="tarjeta hoja-impresa">
        <div className="titulo-hoja">Orden de corte</div>
        <div className="encabezado-hoja">
          <div><span>ID de la orden</span><strong>{o.codigo}</strong></div>
          <div><span>Fecha de la orden</span><strong>{o.fecha}</strong></div>
          <div><span>Creada</span><strong>{formatoFechaHora(o.creadoEn)}</strong></div>
          <div><span>Referencia</span><strong>{o.referencia}</strong></div>
          <div><span>OP</span><strong>{o.op}</strong></div>
          <div className="ancho"><span>Telas</span><strong>{o.telas.length ? o.telas.join(', ') : '—'}</strong></div>
          <div className="ancho"><span>Descripción</span><strong>{o.descripcion || '—'}</strong></div>
          <div className="ancho">
            <span>Cortadores</span>
            <strong>{o.cortadores.length ? o.cortadores.map((c) => `${c.nombre} (${c.cargo})`).join(', ') : '—'}</strong>
          </div>
        </div>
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
                  <td><strong>{c.color || '—'}</strong></td>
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
                    <td className="num"><strong>{formatoNumero(metrosExtendidos(t.capas, o.trazos))}</strong></td>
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
          <span>Prendas: <strong>{formatoNumero(totales.total)}</strong></span>
          <span>Metros de tela: <strong>{formatoNumero(resumen.metros)}</strong></span>
          <span>Extendidos: <strong>{formatoNumero(resumen.extendidos)} m</strong></span>
          {o.tendidos.length > 0 && (
            <span className={resumen.diferencia > 0 ? 'texto-error' : ''}><strong>{textoDiferencia(resumen.diferencia, formatoNumero)}</strong></span>
          )}
        </div>

        <h3>Tiempo del corte</h3>
        <div className="no-imprimir">
          <TemporizadorOrden
            id={o.id}
            valor={{ tiempoSegundos: o.tiempoSegundos, cronometroDesde: o.cronometroDesde }}
            accion={temporizadorAction}
          />
        </div>
        {/* Al imprimir sale el tiempo como texto. */}
        <p className="solo-imprimir">
          {formatoDuracion(segundosTemporizador(o.tiempoSegundos, o.cronometroDesde))}
          {o.cronometroDesde ? ' (corriendo)' : ''}
        </p>

        <h3>Observaciones</h3>
        <p style={{ whiteSpace: 'pre-wrap', marginTop: 0 }}>{o.observaciones || '—'}</p>

        <p className="nota">
          Registrada por {o.creadoPor ?? '—'} el {formatoFechaHora(o.creadoEn)}
          {o.actualizadoEn - o.creadoEn > 1000 ? ` · última modificación ${formatoFechaHora(o.actualizadoEn)}` : ''}.
        </p>
      </div>
    </>
  );
}
