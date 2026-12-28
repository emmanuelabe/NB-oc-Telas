import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirRol } from '@/lib/auth';
import { obtenerOrden, listarCambiosEstado, listarEdiciones } from '@/modules/ordenes-compra/service';
import { cambiarEstadoAction } from '@/modules/ordenes-compra/actions';
import { MIN_JUSTIFICACION } from '@/modules/ordenes-compra/validation';
import { obtenerRecepcion } from '@/modules/recepcion/service';
import { formatoMoneda, formatoNumero, ESTADOS_ORDEN, RESULTADOS_RECEPCION, resultadoTela, MOTIVOS_DEVOLUCION, formatoFechaHora, ESTADOS_FINALES } from '@/lib/formato';
import { TOLERANCIA } from '@/lib/reglas';
import EstadoForm from './EstadoForm';
import EtiquetaEstado from '@/components/EtiquetaEstado';
import Justificacion from '@/components/Justificacion';

/** Referencia con una miniatura de la foto de la tela al lado. */
function RefConFoto({ tela }) {
  return (
    <span className="ref-con-foto">
      {tela.fotoUrl ? (
        <a href={tela.fotoUrl} target="_blank" rel="noreferrer" title="Ver foto">
          <img src={tela.fotoUrl} alt={tela.nombre} />
        </a>
      ) : (
        <span className="sin-foto-mini" title="Sin foto" />
      )}
      <strong>{tela.referencia}</strong>
    </span>
  );
}

/**
 * Detalle completo de una orden de compra. Lo usan dos páginas:
 *  - /ordenes/[id]  (desde Órdenes de compra)
 *  - /pedidos/[id]  (desde Pedidos, para no salir de esa sección)
 * @param volver { href, texto } enlace para regresar a la lista de origen
 */
export default async function DetalleOrden({ id, creada = false, editada = false, volver }) {
  const sesion = await requerirRol('ADMIN', 'USUARIO');
  const idNumero = Number(id);
  if (!Number.isInteger(idNumero) || idNumero <= 0) notFound();

  const orden = await obtenerOrden(idNumero);
  if (!orden) notFound();

  const [recepcion, cambios, ediciones] = await Promise.all([
    obtenerRecepcion(orden.id),
    listarCambiosEstado(orden.id),
    listarEdiciones(orden.id),
  ]);
  // Cambios de estado y correcciones juntos, lo más reciente primero.
  const historial = [
    ...cambios.map((c) => ({ ...c, clave: `estado-${c.id}` })),
    ...ediciones.map((e) => ({ ...e, clave: `edicion-${e.id}` })),
  ].sort((a, b) => b.fecha.localeCompare(a.fecha));
  const ultima = historial[0];
  const accionEstado = cambiarEstadoAction.bind(null, orden.id);
  // Se puede recibir parcialmente si en la verificación hubo telas aceptadas y telas devueltas.
  const puedeParcial =
    orden.detalles.some((d) => d.resultado === 'ACEPTADA') && orden.detalles.some((d) => d.resultado === 'DEVUELTA');
  // Lo que llegó de cada tela (si el pedido ya se verificó).
  const llegadaPorLinea = new Map((recepcion?.detalles ?? []).map((d) => [d.ordenDetalleId, d]));
  // Para definir un pedido "Pendiente por verificación": lo que se anotó de cada tela al llegar.
  const telasPorDefinir = orden.detalles.map((d) => {
    const llegada = llegadaPorLinea.get(d.id);
    return {
      id: d.id,
      nombre: `${d.referencia} · ${d.nombre}`,
      metraje: d.metraje,
      precio: d.precioUnitario,
      resultado: d.resultado,
      motivo: d.motivoDevolucion,
      detalle: d.detalleDevolucion,
      justificacionParcial: d.justificacionParcial,
      rollos: (llegada?.rollosDetalle ?? []).map((r) => ({ metraje: r.metraje, devuelto: r.devuelto })),
    };
  });
  const pagoDefinido = orden.valorAPagar !== null;
  const metrosPedidos = orden.detalles.reduce((s, d) => s + d.metraje, 0);
  const metrosLlegados = (recepcion?.detalles ?? []).reduce((s, d) => s + d.metrajeLlegado, 0);
  const recibidas = orden.detalles.filter((d) => d.recibida === true).length;
  const noRecibidas = orden.detalles.filter((d) => d.recibida === false).length;

  return (
    <>
      <div className="encabezado">
        <div style={{ display: 'flex', gap: '.75rem', alignItems: 'flex-start' }}>
          <h1 style={{ margin: 0 }}>{orden.numero}</h1>
          <EtiquetaEstado estado={orden.estado} movimiento={orden.ultimoMovimiento} />
        </div>
        <div className="acciones-fila">
          <Link href={volver.href}>← {volver.texto}</Link>
          {/* Corregir la orden: solo el administrador y mientras no haya llegado. */}
          {sesion.rol === 'ADMIN' && orden.estado === 'PENDIENTE' && !recepcion && (
            <Link href={`/ordenes/${orden.id}/editar`} className="boton secundario">✏ Editar orden</Link>
          )}
        </div>
      </div>

      {editada && <div className="alerta ok"><strong>Cambios guardados.</strong> Lo que cambió quedó en el historial.</div>}

      {creada && (
        <div className="alerta ok">
          <strong>¡Orden creada!</strong> Quedó como <em>Pendiente</em> hasta que llegue y el verificador la revise.
        </div>
      )}

      <div className="tarjeta rejilla">
        <div>
          <label>Proveedor</label>
          <div>{orden.proveedor.nombre}</div>
          <div className="nota">{[orden.proveedor.telefono, orden.proveedor.correo].filter(Boolean).join(' · ')}</div>
        </div>
        <div>
          <label>Fecha de la orden</label>
          <div>{orden.fecha}</div>
        </div>
        {(orden.estado === 'PENDIENTE' || orden.fechaEsperada) && (
          <div>
            <label>{orden.estado === 'PENDIENTE' ? 'Debe llegar' : 'Debía llegar'}</label>
            <div>{orden.fechaEsperada ?? '—'}</div>
          </div>
        )}
        <div>
          <label>Llegada</label>
          {recepcion ? (
            <>
              <div>{recepcion.fechaLlegada}</div>
              <div className="nota">Registrada: {formatoFechaHora(recepcion.registradaEn)}</div>
              <div className="nota">Verificó: {recepcion.verificador}</div>
            </>
          ) : (
            <div className="nota">Aún no ha llegado</div>
          )}
        </div>
        <div>
          <label>Última acción</label>
          {ultima ? (
            <>
              <div>{ultima.cambios ? 'Editada' : ESTADOS_ORDEN[ultima.estadoNuevo]}</div>
              <div className="nota">
                {formatoFechaHora(ultima.fecha)} · {ultima.usuario}
              </div>
            </>
          ) : (
            <div className="nota">Sin movimientos</div>
          )}
        </div>
        <div>
          <label>Telas</label>
          <div>
            {orden.detalles.length} tela{orden.detalles.length === 1 ? '' : 's'} · {formatoNumero(Math.round(metrosPedidos * 100) / 100)} m pedidos
          </div>
          {recepcion && (
            <div className="nota">
              {formatoNumero(Math.round(metrosLlegados * 100) / 100)} m llegaron
              {pagoDefinido && ` · ${recibidas} recibida${recibidas === 1 ? '' : 's'}, ${noRecibidas} no recibida${noRecibidas === 1 ? '' : 's'}`}
            </div>
          )}
        </div>
        <div className="valor-destacado">
          <label>{pagoDefinido && orden.valorAPagar !== orden.valorTotal ? 'Valor a pagar' : 'Valor total'}</label>
          <div className="monto">{formatoMoneda(pagoDefinido ? orden.valorAPagar : orden.valorTotal)}</div>
          {pagoDefinido && orden.valorAPagar !== orden.valorTotal && (
            <div className="nota">Pedido: {formatoMoneda(orden.valorTotal)} (se paga lo recibido)</div>
          )}
        </div>
        {(orden.observaciones || recepcion?.observaciones) && (
          <div style={{ gridColumn: '1 / -1' }}>
            <label>Observaciones</label>
            {orden.observaciones && <div style={{ whiteSpace: 'pre-wrap' }}>{orden.observaciones}</div>}
            {recepcion?.observaciones && <div className="nota" style={{ whiteSpace: 'pre-wrap' }}>Llegada: {recepcion.observaciones}</div>}
          </div>
        )}
      </div>

      {orden.ultimoMovimiento?.justificacion && (
        <Justificacion
          texto={orden.ultimoMovimiento.justificacion}
          estado={orden.ultimoMovimiento.estado}
          fecha={orden.ultimoMovimiento.fecha}
          usuario={orden.ultimoMovimiento.usuario}
        />
      )}

      <div className="encabezado" style={{ marginBottom: '.5rem' }}>
        <h2 style={{ margin: 0 }}>Telas</h2>
        {recepcion && (
          <Link href={`/ordenes/${orden.id}/etiquetas`} className="boton secundario pequeno no-imprimir">🏷 Imprimir QR de los rollos</Link>
        )}
      </div>
      {recepcion && !pagoDefinido && (
        <div className="alerta aviso">
          Pendiente por verificación: aún no se ha decidido qué telas se reciben. El valor a pagar se calculará cuando se defina el estado.
        </div>
      )}
      <div className="tarjeta tabla-contenedor" style={{ padding: 0 }}>
        <table className="tabla-apilable">
          <thead>
            <tr>
              <th>Tela</th>
              <th className="num">Pedido (m)</th>
              <th className="num">Precio / m</th>
              <th className="num">Subtotal</th>
              {recepcion && (
                <>
                  <th className="num">Llegó (m)</th>
                  <th>Rollos (m)</th>
                  <th>Resultado</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {orden.detalles.map((d) => {
              const llegada = llegadaPorLinea.get(d.id);
              const noSePaga = d.recibida === false;
              // Llegaron menos o más metros de los pedidos: se paga lo recibido.
              const seAjusta = d.recibida === true && d.subtotalRecibido !== null && d.subtotalRecibido !== d.subtotal;
              return (
                <tr key={d.id} className={noSePaga ? 'fila-no-recibida' : ''}>
                  <td data-label="Tela" className="celda-titulo">
                    <RefConFoto tela={d} />
                    <div className="nota">{d.nombre}</div>
                    <div className="nota">Composición: {d.composicion ?? '—'}</div>
                    <div className="nota">Ancho: {d.ancho !== null ? `${formatoNumero(d.ancho)} m` : '—'}</div>
                  </td>
                  <td data-label="Pedido (m)" className="num">{formatoNumero(d.metraje)}</td>
                  <td data-label="Precio / m" className="num">{formatoMoneda(d.precioUnitario)}</td>
                  <td data-label="Subtotal" className={`num ${noSePaga || seAjusta ? 'tachado' : ''}`}>
                    {formatoMoneda(d.subtotal)}
                    {seAjusta && (
                      <div className="nota" style={{ textDecoration: 'none' }}>Se paga: {formatoMoneda(d.subtotalRecibido)}</div>
                    )}
                  </td>
                  {recepcion && (
                    <>
                      <td data-label="Llegó (m)" className="num">
                        {llegada ? (
                          <>
                            {formatoNumero(llegada.metrajeLlegado)}
                            {llegada.resultado === 'ACEPTADA' && llegada.metrajeRecibido !== llegada.metrajeLlegado && (
                              <div className="nota">Se quedan {formatoNumero(llegada.metrajeRecibido)}</div>
                            )}
                            <div className={`nota ${llegada.dentroTolerancia ? 'texto-ok' : 'texto-error'}`}>
                              {llegada.diferencia > 0 ? '+' : ''}
                              {formatoNumero(llegada.diferencia)} ({llegada.dentroTolerancia ? 'dentro' : 'fuera'} de ±{TOLERANCIA * 100}%)
                            </div>
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td data-label="Rollos (m)" style={{ fontSize: '.85rem' }}>
                        {llegada?.rollosDetalle.length ? (
                          <>
                            {llegada.rollosDetalle.length}:{' '}
                            {llegada.rollosDetalle.map((r, k) => (
                              <span key={r.numero}>
                                {k > 0 && ' · '}
                                {r.devuelto && llegada.resultado === 'ACEPTADA' ? (
                                  <span className="texto-error" title={r.motivo ?? ''}><s>{formatoNumero(r.metraje)}</s> ↩</span>
                                ) : (
                                  formatoNumero(r.metraje)
                                )}
                              </span>
                            ))}
                            {llegada.resultado === 'ACEPTADA' &&
                              llegada.rollosDetalle
                                .filter((r) => r.devuelto)
                                .map((r) => (
                                  <div key={`m${r.numero}`} className="nota texto-error">
                                    Rollo {r.numero} devuelto{r.motivo ? `: ${r.motivo}` : ''}
                                  </div>
                                ))}
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td data-label="Resultado">
                        {llegada ? (
                          <>
                            <span className={`etiqueta ${resultadoTela(llegada.resultado, llegada.parcial)}`}>
                              {RESULTADOS_RECEPCION[resultadoTela(llegada.resultado, llegada.parcial)]}
                            </span>
                            {llegada.motivoDevolucion && <div className="nota">{MOTIVOS_DEVOLUCION[llegada.motivoDevolucion]}</div>}
                            {llegada.detalleDevolucion && <div className="nota">{llegada.detalleDevolucion}</div>}
                            {llegada.justificacionParcial && (
                              <div className="nota"><strong>Por qué parcial:</strong> {llegada.justificacionParcial}</div>
                            )}
                            {llegada.fotoLlegadaUrl && (
                              <a href={llegada.fotoLlegadaUrl} target="_blank" rel="noreferrer" className="nota" style={{ display: 'block' }}>
                                <img src={llegada.fotoLlegadaUrl} alt={`Llegada de ${d.referencia}`} className="miniatura" />
                              </a>
                            )}
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="fila-total">
              <td colSpan={3}>Valor total del pedido</td>
              <td className="num">{formatoMoneda(orden.valorTotal)}</td>
              {recepcion && <td colSpan={3} />}
            </tr>
            {pagoDefinido && orden.valorAPagar !== orden.valorTotal && (
              <tr>
                <td colSpan={3}>Diferencia entre lo pedido y lo recibido</td>
                <td className="num">
                  {orden.valorAPagar < orden.valorTotal ? '−' : '+'} {formatoMoneda(Math.abs(orden.valorTotal - orden.valorAPagar))}
                </td>
                {recepcion && <td colSpan={3} />}
              </tr>
            )}
            {pagoDefinido && orden.valorAPagar !== orden.valorTotal && (
              <tr className="fila-total">
                <td colSpan={3}>
                  <strong>Valor a pagar</strong> <span className="nota">(lo recibido)</span>
                </td>
                <td className="num" style={{ color: 'var(--primario)' }}>{formatoMoneda(orden.valorAPagar)}</td>
                {recepcion && <td colSpan={3} />}
              </tr>
            )}
          </tfoot>
        </table>
      </div>

      {/* Los estados finales (Recibida, Devuelta, Anulada) no se pueden cambiar: no se muestra el formulario. */}
      {!ESTADOS_FINALES.includes(orden.estado) && (
        <>
          <h2>Estado del pedido</h2>
          <div className="tarjeta">
            <EstadoForm
              key={orden.estado}
              accion={accionEstado}
              estadoActual={orden.estado}
              puedeParcial={puedeParcial}
              telas={telasPorDefinir}
              minimoJustificacion={MIN_JUSTIFICACION}
            />
          </div>
        </>
      )}

      {historial.length > 0 && (
        <>
          <h2>Historial</h2>
          <div className="tarjeta">
            <ol className="historial">
              {historial.map((c) => (
                <li key={c.clave}>
                  <div className="cabecera">
                    {c.cambios ? (
                      <strong>Se editó la orden</strong>
                    ) : (
                      <span>
                        <span className={`etiqueta ${c.estadoAnterior}`}>{ESTADOS_ORDEN[c.estadoAnterior]}</span>
                        {' → '}
                        <span className={`etiqueta ${c.estadoNuevo}`}>{ESTADOS_ORDEN[c.estadoNuevo]}</span>
                      </span>
                    )}
                    <span className="nota">
                      {formatoFechaHora(c.fecha)} · {c.usuario}
                    </span>
                  </div>
                  {c.cambios && <div style={{ whiteSpace: 'pre-wrap' }}>{c.cambios}</div>}
                </li>
              ))}
            </ol>
          </div>
        </>
      )}
    </>
  );
}
