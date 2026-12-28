import Link from 'next/link';
import { requerirRol } from '@/lib/auth';
import { listarPorLlegar, listarVerificadas } from '@/modules/recepcion/service';
import { formatoNumero, ESTADOS_ORDEN, formatoFechaHora } from '@/lib/formato';

export const metadata = { title: 'Pedidos por llegar · Nauty Blue' };

export default async function RecepcionPage({ searchParams }) {
  await requerirRol('ADMIN', 'VERIFICADOR');
  const { verificada, etiquetas } = await searchParams;
  const [pedidos, verificadas] = await Promise.all([listarPorLlegar(), listarVerificadas()]);

  return (
    <>
      <h1>Pedidos por llegar</h1>
      {typeof verificada === 'string' && (
        <div className="alerta ok" style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <span><strong>¡Listo!</strong> La verificación del pedido {verificada} quedó guardada.</span>
          {typeof etiquetas === 'string' && (
            <Link href={`/recepcion/etiquetas/${etiquetas}`} className="boton pequeno">🏷 Imprimir QR de los rollos</Link>
          )}
        </div>
      )}
      <p className="ayuda">Cuando llegue un pedido, búscalo en la lista y presiona <strong>Verificar</strong> para registrar los rollos que llegaron.</p>

      <div className="tarjeta tabla-contenedor" style={{ padding: 0 }}>
        {pedidos.length === 0 ? (
          <p className="vacio">No hay pedidos pendientes por verificar.</p>
        ) : (
          <table className="tabla-apilable">
            <thead>
              <tr>
                <th>N° OC</th>
                <th>Proveedor</th>
                <th>Fecha de compra</th>
                <th>Fecha de llegada</th>
                <th>Telas pedidas</th>
                <th className="num">Metros pedidos</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {pedidos.map((p) => {
                return (
                  <tr key={p.id}>
                    <td data-label="N° OC" className="celda-titulo"><strong>{p.numero}</strong></td>
                    <td data-label="Proveedor">{p.proveedor}</td>
                    <td data-label="Fecha de compra">{p.fecha}</td>
                    <td data-label="Fecha de llegada">{p.fechaEsperada ?? '—'}</td>
                    <td data-label="Telas pedidas">
                      {p.detalles.map((d) => (
                        <div key={d.id} className="tela-pedida">
                          {d.referencia} — {formatoNumero(d.metrajePedido)} m
                        </div>
                      ))}
                    </td>
                    <td data-label="Metros pedidos" className="num">{formatoNumero(p.totalPedido)}</td>
                    <td className="celda-accion"><Link href={`/recepcion/${p.id}`} className="boton pequeno">Verificar</Link></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <h2>Últimas verificaciones</h2>
      <div className="tarjeta tabla-contenedor" style={{ padding: 0 }}>
        {verificadas.length === 0 ? (
          <p className="vacio">Aún no hay verificaciones.</p>
        ) : (
          <table className="tabla-apilable">
            <thead>
              <tr>
                <th>N° OC</th>
                <th>Proveedor</th>
                <th>Llegó</th>
                <th>Verificó</th>
                <th>Estado del pedido</th>
                <th>Telas</th>
              </tr>
            </thead>
            <tbody>
              {verificadas.map((v) => (
                <tr key={v.id}>
                  <td data-label="N° OC" className="celda-titulo"><strong>{v.numero}</strong></td>
                  <td data-label="Proveedor">{v.proveedor}</td>
                  <td data-label="Llegó">
                    {v.fechaLlegada}
                    <div className="nota">Registrada: {formatoFechaHora(v.registradaEn)}</div>
                  </td>
                  <td data-label="Verificó">{v.verificador}</td>
                  <td data-label="Estado"><span className={`etiqueta ${v.estado}`}>{ESTADOS_ORDEN[v.estado]}</span></td>
                  <td data-label="Telas">
                    {v.aceptadas > 0 && <span className="etiqueta ACEPTADA">{v.aceptadas} aceptada(s)</span>}{' '}
                    {v.devueltas > 0 && <span className="etiqueta DEVUELTA">{v.devueltas} devuelta(s)</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
