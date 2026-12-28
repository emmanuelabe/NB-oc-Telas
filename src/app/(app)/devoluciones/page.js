import Link from 'next/link';
import { requerirSesion } from '@/lib/auth';
import { listarDevoluciones } from '@/modules/recepcion/service';
import { formatoNumero, formatoFechaHora, MOTIVOS_DEVOLUCION, RESULTADOS_RECEPCION, resultadoTela, ESTADOS_ORDEN } from '@/lib/formato';
import { redondear, TOLERANCIA } from '@/lib/reglas';
import Justificacion from '@/components/Justificacion';

export const metadata = { title: 'Devoluciones · Nauty Blue' };

export default async function DevolucionesPage() {
  const sesion = await requerirSesion();
  const pedidos = await listarDevoluciones();
  const puedeVerOrden = sesion.rol !== 'VERIFICADOR';

  return (
    <>
      <h1>Devoluciones</h1>
      <p style={{ color: 'var(--gris)', marginTop: 0 }}>
        Pedidos devueltos al proveedor y telas devueltas de pedidos recibidos parcialmente, con su justificación.
      </p>

      {pedidos.length === 0 && <div className="tarjeta vacio">No hay devoluciones.</div>}

      {pedidos.map((p) => (
        <div className="tarjeta devolucion-pedido" key={p.id}>
          <div className="cabecera">
            <div>
              <h2 style={{ margin: 0 }}>
                {puedeVerOrden ? <Link href={`/ordenes/${p.id}`}>{p.numero}</Link> : p.numero} · {p.proveedor}
              </h2>
              <div className="nota">
                {p.fechaLlegada && <>Llegó el {p.fechaLlegada} (verificó {p.verificador}) · </>}
                {p.fechaDevolucion && <>Decidido el {formatoFechaHora(p.fechaDevolucion)} por {p.devolvio}</>}
              </div>
            </div>
            <span className={`etiqueta ${p.estado}`} style={{ alignSelf: 'flex-start' }}>{ESTADOS_ORDEN[p.estado]}</span>
          </div>

          {p.justificacion ? (
            <Justificacion texto={p.justificacion} estado={p.estado} fecha={p.fechaDevolucion} usuario={p.devolvio} />
          ) : (
            <p className="nota">Sin justificación registrada.</p>
          )}

          <div className="tabla-contenedor">
            <table className="tabla-apilable">
              <thead>
                <tr>
                  <th>Tela</th>
                  <th className="num">Pedido (m)</th>
                  <th className="num">Llegado (m)</th>
                  <th className="num">Diferencia</th>
                  <th>Foto de llegada</th>
                  <th>Resultado y razones</th>
                </tr>
              </thead>
              <tbody>
                {p.telas.map((t) => {
                  const diferencia = redondear(t.metrajeLlegado - t.metrajePedido);
                  return (
                    <tr key={t.id}>
                      <td data-label="Tela" className="celda-nombre">
                        <div style={{ display: 'flex', gap: '.5rem', alignItems: 'center' }}>
                          {t.fotoUrl ? <img src={t.fotoUrl} alt={t.nombre} className="miniatura" /> : <div className="sin-foto">Sin foto</div>}
                          <div>
                            <strong>{t.referencia}</strong>
                            <div className="nota">{t.nombre}</div>
                          </div>
                        </div>
                      </td>
                      <td data-label="Pedido (m)" className="num">{formatoNumero(t.metrajePedido)}</td>
                      <td data-label="Llegado (m)" className="num">
                        {formatoNumero(t.metrajeLlegado)}
                        <div className="nota">{t.rollos} rollo(s)</div>
                      </td>
                      <td data-label="Diferencia" className="num">
                        {diferencia > 0 ? '+' : ''}{formatoNumero(diferencia)}
                        <div className={`nota ${t.dentroTolerancia ? 'texto-ok' : 'texto-error'}`}>
                          {t.dentroTolerancia ? 'Dentro' : 'Fuera'} de ±{TOLERANCIA * 100}%
                        </div>
                      </td>
                      <td data-label="Foto de llegada">
                        {t.fotoLlegadaUrl ? (
                          <a href={t.fotoLlegadaUrl} target="_blank" rel="noreferrer" title="Ver foto en grande">
                            <img src={t.fotoLlegadaUrl} alt={`Llegada de ${t.referencia}`} className="miniatura" />
                          </a>
                        ) : (
                          <span className="nota">—</span>
                        )}
                      </td>
                      <td data-label="Resultado y razones">
                        {t.resultado ? (
                          <span className={`etiqueta ${resultadoTela(t.resultado, t.parcial)}`}>{RESULTADOS_RECEPCION[resultadoTela(t.resultado, t.parcial)]}</span>
                        ) : (
                          <span className="nota">Sin verificar</span>
                        )}
                        {t.motivoDevolucion && <div className="nota">{MOTIVOS_DEVOLUCION[t.motivoDevolucion]}</div>}
                        {t.detalleDevolucion && <div className="nota">{t.detalleDevolucion}</div>}
                        {t.rollosDevueltos.map((r) => (
                          <div key={r.numero} className="nota texto-error">
                            Rollo {r.numero} ({formatoNumero(r.metraje)} m) devuelto{r.motivo ? `: ${r.motivo}` : ''}
                          </div>
                        ))}
                        {t.justificacionParcial && (
                          <div className="nota"><strong>Parcial</strong> (se quedan {formatoNumero(t.metrajeRecibido)} m): {t.justificacionParcial}</div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </>
  );
}
