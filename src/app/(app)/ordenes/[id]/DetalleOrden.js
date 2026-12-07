import Link from 'next/link';
import { notFound } from 'next/navigation';
import { obtenerOrden, listarCambiosEstado } from '@/modules/ordenes-compra/service';
import { cambiarEstadoAction } from '@/modules/ordenes-compra/actions';
import { MIN_JUSTIFICACION } from '@/modules/ordenes-compra/validation';
import { obtenerRecepcion } from '@/modules/recepcion/service';
import { formatoMoneda, formatoNumero, ESTADOS_ORDEN, RESULTADOS_RECEPCION, MOTIVOS_DEVOLUCION, formatoFechaHora, ESTADOS_FINALES } from '@/lib/formato';
import { TOLERANCIA } from '@/lib/reglas';
import { qrPedidoSvg } from '@/lib/qr';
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
export default async function DetalleOrden({ id, creada = false, volver }) {
  const idNumero = Number(id);
  if (!Number.isInteger(idNumero) || idNumero <= 0) notFound();

  const orden = await obtenerOrden(idNumero);
  if (!orden) notFound();

  const [recepcion, cambios] = await Promise.all([obtenerRecepcion(orden.id), listarCambiosEstado(orden.id)]);
  // QR de cada tela del pedido: al escanearlo se ve solo esa tela en este pedido.
  const qrs = Object.fromEntries(await Promise.all(orden.detalles.map(async (d) => [d.id, await qrPedidoSvg(d.id)])));
  const accionEstado = cambiarEstadoAction.bind(null, orden.id);
  // Se puede recibir parcialmente si en la verificación hubo telas aceptadas y telas devueltas.
  const puedeParcial =
    orden.detalles.some((d) => d.resultado === 'ACEPTADA') && orden.detalles.some((d) => d.resultado === 'DEVUELTA');
  const telasRecibidas = orden.detalles.filter((d) => d.recibida === true);
  const telasNoRecibidas = orden.detalles.filter((d) => d.recibida === false);
  const pagoDefinido = orden.valorAPagar !== null;

  return (
    <>
      <div className="encabezado">
        <div style={{ display: 'flex', gap: '.75rem', alignItems: 'flex-start' }}>
          <h1 style={{ margin: 0 }}>{orden.numero}</h1>
          <EtiquetaEstado estado={orden.estado} movimiento={orden.ultimoMovimiento} />
        </div>
        <Link href={volver.href}>← {volver.texto}</Link>
      </div>

      {creada && (
        <div className="alerta ok">
          <strong>¡Orden creada!</strong> Quedó como <em>Pendiente</em> hasta que llegue y el verificador la revise.
        </div>
      )}

      <div className="tarjeta rejilla">
        <div>
          <label>Proveedor</label>
          <div>{orden.proveedor.nombre}</div>
          <div style={{ color: 'var(--gris)', fontSize: '.85rem' }}>
            {[orden.proveedor.telefono, orden.proveedor.correo].filter(Boolean).join(' · ')}
          </div>
        </div>
        <div>
          <label>Fecha de la orden</label>
          <div>{orden.fecha}</div>
        </div>
        <div>
          <label>Fecha de entrada</label>
          <div>{orden.fechaProgramada ?? '—'}</div>
        </div>
        <div>
          <label>Última acción</label>
          {orden.ultimoMovimiento ? (
            <>
              <div>{formatoFechaHora(orden.ultimoMovimiento.fecha)}</div>
              <div style={{ color: 'var(--gris)', fontSize: '.85rem' }}>
                {ESTADOS_ORDEN[orden.ultimoMovimiento.estado]} · {orden.ultimoMovimiento.usuario}
              </div>
            </>
          ) : (
            <div style={{ color: 'var(--gris)' }}>Sin movimientos</div>
          )}
        </div>
        {orden.llegada && (
          <div>
            <label>Llegada</label>
            <div>{formatoFechaHora(orden.llegada.registradaEn)}</div>
            <div style={{ color: 'var(--gris)', fontSize: '.85rem' }}>Fecha de llegada: {orden.llegada.fecha}</div>
          </div>
        )}
        <div>
          <label>Valor total del pedido</label>
          <div style={{ fontSize: '1.2rem', fontWeight: 700 }}>{formatoMoneda(orden.valorTotal)}</div>
        </div>
        {pagoDefinido && orden.valorAPagar !== orden.valorTotal && (
          <div>
            <label>Valor a pagar</label>
            <div style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--primario)' }}>{formatoMoneda(orden.valorAPagar)}</div>
            <div style={{ color: 'var(--gris)', fontSize: '.85rem' }}>Solo lo recibido</div>
          </div>
        )}
        {orden.observaciones && (
          <div style={{ gridColumn: '1 / -1' }}>
            <label>Observaciones</label>
            <div style={{ whiteSpace: 'pre-wrap' }}>{orden.observaciones}</div>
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

      <div className="tarjeta tabla-contenedor" style={{ padding: 0 }}>
        <table>
          <thead>
            <tr>
              <th>QR</th>
              <th>Foto</th>
              <th>Referencia</th>
              <th>Tela</th>
              <th>Composición</th>
              <th className="num">Ancho (m)</th>
              <th className="num">Metraje (m)</th>
              <th className="num">Precio / m</th>
              <th className="num">Subtotal</th>
            </tr>
          </thead>
          <tbody>
            {orden.detalles.map((d) => (
              <tr key={d.id}>
                <td>
                  <div
                    className="qr-tabla qr-ampliable"
                    data-titulo={`QR de ${d.referencia} · ${orden.numero}`}
                    title="Toca para ver el QR en grande"
                    dangerouslySetInnerHTML={{ __html: qrs[d.id] }}
                  />
                </td>
                <td>
                  {d.fotoUrl ? (
                    <a href={d.fotoUrl} target="_blank" rel="noreferrer">
                      <img src={d.fotoUrl} alt={d.nombre} className="miniatura" />
                    </a>
                  ) : (
                    <div className="sin-foto">Sin foto</div>
                  )}
                </td>
                <td><strong>{d.referencia}</strong></td>
                <td>{d.nombre}</td>
                <td>{d.composicion ?? '—'}</td>
                <td className="num">{d.ancho !== null ? formatoNumero(d.ancho) : '—'}</td>
                <td className="num">{formatoNumero(d.metraje)}</td>
                <td className="num">{formatoMoneda(d.precioUnitario)}</td>
                <td className="num">{formatoMoneda(d.subtotal)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={8}>Valor total a pagar</td>
              <td className="num">{formatoMoneda(orden.valorTotal)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      {recepcion && (
        <>
          <div className="encabezado" style={{ marginBottom: '.5rem' }}>
            <h2 style={{ margin: 0 }}>Recepción y pago</h2>
          </div>
          <div className="tarjeta">
            {!pagoDefinido ? (
              <div className="alerta aviso" style={{ marginBottom: 0 }}>
                El pedido está <strong>pendiente por verificación</strong>: aún no se ha decidido qué telas se reciben.
                El valor a pagar se calculará cuando se defina el estado.
              </div>
            ) : (
              <>
                <h3 style={{ marginTop: 0 }}>Telas recibidas ({telasRecibidas.length})</h3>
                {telasRecibidas.length === 0 ? (
                  <p className="nota">No se recibió ninguna tela.</p>
                ) : (
                  <div className="tabla-contenedor">
                    <table>
                      <thead>
                        <tr>
                          <th>Referencia</th>
                          <th>Tela</th>
                          <th className="num">Metraje (m)</th>
                          <th className="num">Precio / m</th>
                          <th className="num">Subtotal</th>
                        </tr>
                      </thead>
                      <tbody>
                        {telasRecibidas.map((d) => (
                          <tr key={d.id}>
                            <td><RefConFoto tela={d} /></td>
                            <td>{d.nombre}</td>
                            <td className="num">{formatoNumero(d.metraje)}</td>
                            <td className="num">{formatoMoneda(d.precioUnitario)}</td>
                            <td className="num">{formatoMoneda(d.subtotal)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {telasNoRecibidas.length > 0 && (
                  <>
                    <h3>Telas no recibidas ({telasNoRecibidas.length})</h3>
                    <div className="tabla-contenedor">
                      <table>
                        <thead>
                          <tr>
                            <th>Referencia</th>
                            <th>Tela</th>
                            <th>Motivo</th>
                            <th className="num">Subtotal (no se paga)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {telasNoRecibidas.map((d) => (
                            <tr key={d.id} className="fila-no-recibida">
                              <td><RefConFoto tela={d} /></td>
                              <td>{d.nombre}</td>
                              <td>
                                {d.motivoDevolucion ? MOTIVOS_DEVOLUCION[d.motivoDevolucion] : 'Pedido devuelto completo'}
                                {d.detalleDevolucion && <div className="nota">{d.detalleDevolucion}</div>}
                              </td>
                              <td className="num tachado">{formatoMoneda(d.subtotal)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}

                <div className="pago-resumen">
                  <div>
                    <span>Valor total del pedido completo</span>
                    <strong>{formatoMoneda(orden.valorTotal)}</strong>
                  </div>
                  <div>
                    <span>No se paga (telas no recibidas)</span>
                    <strong>− {formatoMoneda(orden.valorTotal - orden.valorAPagar)}</strong>
                  </div>
                  <div className="a-pagar">
                    <span>Valor a pagar</span>
                    <strong>{formatoMoneda(orden.valorAPagar)}</strong>
                  </div>
                </div>
              </>
            )}
          </div>
        </>
      )}

      <h2>Verificación de llegada</h2>
      {!recepcion ? (
        <div className="tarjeta" style={{ color: 'var(--gris)' }}>Este pedido aún no ha sido verificado.</div>
      ) : (
        <>
          <div className="tarjeta rejilla">
            <div>
              <label>Fecha de llegada</label>
              <div>{recepcion.fechaLlegada}</div>
            </div>
            <div>
              <label>Hora de registro de llegada</label>
              <div>{formatoFechaHora(recepcion.registradaEn)}</div>
            </div>
            <div>
              <label>Verificó</label>
              <div>{recepcion.verificador}</div>
            </div>
            {recepcion.observaciones && (
              <div style={{ gridColumn: '1 / -1' }}>
                <label>Observaciones</label>
                <div style={{ whiteSpace: 'pre-wrap' }}>{recepcion.observaciones}</div>
              </div>
            )}
          </div>
          <div className="tarjeta tabla-contenedor" style={{ padding: 0 }}>
            <table>
              <thead>
                <tr>
                  <th>Referencia</th>
                  <th>Tela</th>
                  <th className="num">Pedido (m)</th>
                  <th className="num">Llegado (m)</th>
                  <th className="num">Diferencia</th>
                  <th>Rollos (m)</th>
                  <th>Foto de llegada</th>
                  <th>Resultado</th>
                </tr>
              </thead>
              <tbody>
                {recepcion.detalles.map((d) => (
                  <tr key={d.id}>
                    <td><strong>{d.referencia}</strong></td>
                    <td>{d.nombre}</td>
                    <td className="num">{formatoNumero(d.metrajePedido)}</td>
                    <td className="num">{formatoNumero(d.metrajeLlegado)}</td>
                    <td className="num">
                      {d.diferencia > 0 ? '+' : ''}{formatoNumero(d.diferencia)}
                      <div className={`nota ${d.dentroTolerancia ? 'texto-ok' : 'texto-error'}`}>
                        {d.dentroTolerancia ? 'Dentro' : 'Fuera'} de ±{TOLERANCIA * 100}%
                      </div>
                    </td>
                    <td style={{ fontSize: '.85rem' }}>
                      {d.rollos.length ? `${d.rollos.length}: ${d.rollos.map((m) => formatoNumero(m)).join(' · ')}` : '—'}
                    </td>
                    <td>
                      {d.fotoLlegadaUrl ? (
                        <a href={d.fotoLlegadaUrl} target="_blank" rel="noreferrer" title="Ver foto en grande">
                          <img src={d.fotoLlegadaUrl} alt={`Llegada de ${d.referencia}`} className="miniatura" />
                        </a>
                      ) : (
                        <span className="nota">—</span>
                      )}
                    </td>
                    <td>
                      <span className={`etiqueta ${d.resultado}`}>{RESULTADOS_RECEPCION[d.resultado]}</span>
                      {d.motivoDevolucion && <div className="nota">{MOTIVOS_DEVOLUCION[d.motivoDevolucion]}</div>}
                      {d.detalleDevolucion && <div className="nota">{d.detalleDevolucion}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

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
              minimoJustificacion={MIN_JUSTIFICACION}
            />
          </div>
        </>
      )}

      {cambios.length > 0 && (
        <>
          <h2>Historial de estados</h2>
          <div className="tarjeta">
            <ol className="historial">
              {cambios.map((c) => (
                <li key={c.id}>
                  <div className="cabecera">
                    <span>
                      <span className={`etiqueta ${c.estadoAnterior}`}>{ESTADOS_ORDEN[c.estadoAnterior]}</span>
                      {' → '}
                      <span className={`etiqueta ${c.estadoNuevo}`}>{ESTADOS_ORDEN[c.estadoNuevo]}</span>
                    </span>
                    <span className="nota">
                      {formatoFechaHora(c.fecha)} · {c.usuario}
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </>
      )}
    </>
  );
}
