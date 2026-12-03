import Link from 'next/link';
import { notFound } from 'next/navigation';
import { obtenerOrden, listarCambiosEstado } from '@/modules/ordenes-compra/service';
import { cambiarEstadoAction } from '@/modules/ordenes-compra/actions';
import { MIN_JUSTIFICACION } from '@/modules/ordenes-compra/validation';
import { obtenerRecepcion } from '@/modules/recepcion/service';
import { formatoMoneda, formatoNumero, ESTADOS_ORDEN, RESULTADOS_RECEPCION, MOTIVOS_DEVOLUCION, formatoFechaHora, ESTADOS_FINALES } from '@/lib/formato';
import { TOLERANCIA } from '@/lib/reglas';
import EstadoForm from './EstadoForm';

export default async function DetalleOrdenPage({ params }) {
  const { id } = await params;
  const idNumero = Number(id);
  if (!Number.isInteger(idNumero) || idNumero <= 0) notFound();

  const orden = await obtenerOrden(idNumero);
  if (!orden) notFound();

  const [recepcion, cambios] = await Promise.all([obtenerRecepcion(orden.id), listarCambiosEstado(orden.id)]);
  const accionEstado = cambiarEstadoAction.bind(null, orden.id);
  // Todo cuadró en la verificación: todas las telas aceptadas y dentro de la tolerancia.
  const todoBien = Boolean(recepcion) && recepcion.detalles.every((d) => d.resultado === 'ACEPTADA' && d.dentroTolerancia);

  return (
    <>
      <div className="encabezado">
        <h1>
          {orden.numero} <span className={`etiqueta ${orden.estado}`}>{ESTADOS_ORDEN[orden.estado]}</span>
        </h1>
        <Link href="/ordenes">← Volver al listado</Link>
      </div>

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
          <label>Fecha programada</label>
          <div>{orden.fechaProgramada ?? '—'}</div>
        </div>
        <div>
          <label>Valor total a pagar</label>
          <div style={{ fontSize: '1.2rem', fontWeight: 700 }}>{formatoMoneda(orden.valorTotal)}</div>
        </div>
        {orden.observaciones && (
          <div style={{ gridColumn: '1 / -1' }}>
            <label>Observaciones</label>
            <div style={{ whiteSpace: 'pre-wrap' }}>{orden.observaciones}</div>
          </div>
        )}
      </div>

      <div className="tarjeta tabla-contenedor" style={{ padding: 0 }}>
        <table>
          <thead>
            <tr>
              <th>Foto</th>
              <th>Referencia</th>
              <th>Tela</th>
              <th className="num">Metraje (m)</th>
              <th className="num">Precio / m</th>
              <th className="num">Subtotal</th>
            </tr>
          </thead>
          <tbody>
            {orden.detalles.map((d) => (
              <tr key={d.id}>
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
                <td className="num">{formatoNumero(d.metraje)}</td>
                <td className="num">{formatoMoneda(d.precioUnitario)}</td>
                <td className="num">{formatoMoneda(d.subtotal)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={5}>Valor total a pagar</td>
              <td className="num">{formatoMoneda(orden.valorTotal)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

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

      <h2>Estado del pedido</h2>
      <div className="tarjeta">
        {ESTADOS_FINALES.includes(orden.estado) ? (
          <div className="alerta error" style={{ marginBottom: 0 }}>
            Este pedido fue <strong>devuelto</strong> al proveedor. Su estado es permanente y no se puede cambiar.
          </div>
        ) : (
          <EstadoForm
            key={orden.estado}
            accion={accionEstado}
            estadoActual={orden.estado}
            verificada={Boolean(recepcion)}
            todoBien={todoBien}
            minimoJustificacion={MIN_JUSTIFICACION}
          />
        )}

        {cambios.length > 0 && (
          <div className="tabla-contenedor" style={{ marginTop: '1.25rem' }}>
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Usuario</th>
                  <th>Cambio</th>
                  <th>Justificación</th>
                </tr>
              </thead>
              <tbody>
                {cambios.map((c) => (
                  <tr key={c.id}>
                    <td style={{ whiteSpace: 'nowrap' }}>{formatoFechaHora(c.fecha)}</td>
                    <td>{c.usuario}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <span className={`etiqueta ${c.estadoAnterior}`}>{ESTADOS_ORDEN[c.estadoAnterior]}</span> →{' '}
                      <span className={`etiqueta ${c.estadoNuevo}`}>{ESTADOS_ORDEN[c.estadoNuevo]}</span>
                    </td>
                    <td style={{ whiteSpace: 'pre-wrap' }}>{c.justificacion ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
