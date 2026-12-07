import Link from 'next/link';
import { notFound } from 'next/navigation';
import { obtenerEtiquetasOrden } from '@/modules/recepcion/service';
import { qrPedidoSvg } from '@/lib/qr';
import { formatoNumero } from '@/lib/formato';
import EtiquetaQR from './EtiquetaQR';
import BotonImprimir from './BotonImprimir';

/**
 * Hoja de etiquetas QR de una orden. Cada tela del pedido tiene su propio QR (distingue
 * referencia, color y pedido): al escanearlo se ve la información de la tela y del pedido.
 * Orden verificada: una etiqueta por rollo recibido. Sin verificar: una por tela.
 */
export default async function EtiquetasOrden({ id, volver, copias = 1 }) {
  const idNumero = Number(id);
  if (!Number.isInteger(idNumero) || idNumero <= 0) notFound();
  const datos = await obtenerEtiquetasOrden(idNumero);
  if (!datos) notFound();

  const telas = await Promise.all(datos.telas.map(async (t) => ({ ...t, svg: await qrPedidoSvg(t.ordenDetalleId) })));
  const etiquetas = telas.flatMap((t) =>
    t.rollos.length
      ? t.rollos.map((r) => ({
          clave: `${t.ordenDetalleId}-${r.numero}`,
          t,
          lineas: [
            `Rollo ${r.numero} de ${t.rollos.length} · ${formatoNumero(r.metraje)} m`,
            `OC ${datos.numero} · ${datos.proveedor}`,
            `Llegó: ${datos.fechaLlegada}`,
          ],
        }))
      : Array.from({ length: copias }, (_, k) => ({
          clave: `${t.ordenDetalleId}-${k}`,
          t,
          lineas: [
            `Pedido: ${formatoNumero(t.metrajePedido)} m`,
            `OC ${datos.numero} · ${datos.proveedor}`,
            `Compra: ${datos.fechaCompra}`,
          ],
        })),
  );

  return (
    <>
      <div className="encabezado no-imprimir">
        <h1>Etiquetas QR · {datos.numero}</h1>
        <Link href={volver.href}>← {volver.texto}</Link>
      </div>
      <p className="ayuda">
        {etiquetas.length} etiqueta{etiquetas.length === 1 ? '' : 's'}
        {datos.fechaLlegada ? ', una por cada rollo recibido' : ''}. Cada tela del pedido tiene su propio QR (según su color): al
        escanearlo se ve la tela y el pedido.
      </p>
      {!datos.fechaLlegada && (
        <form method="get" className="tarjeta filtros no-imprimir">
          <div className="campo">
            <label htmlFor="copias">Etiquetas por cada tela (ej. cuántos rollos llegaron)</label>
            <input id="copias" name="copias" type="number" min="1" max="60" defaultValue={copias} />
          </div>
          <button type="submit" className="secundario">Actualizar</button>
        </form>
      )}

      {etiquetas.length === 0 ? (
        <div className="tarjeta vacio">Esta orden no tiene telas para etiquetar.</div>
      ) : (
        <>
          <div className="no-imprimir" style={{ marginBottom: '1rem' }}>
            <BotonImprimir />
            <span className="nota" style={{ marginLeft: '.75rem' }}>Consejo: en la ventana de impresión puedes escoger &quot;Guardar como PDF&quot;.</span>
          </div>
          <div className="hoja-etiquetas">
            {etiquetas.map((e) => (
              <EtiquetaQR key={e.clave} svg={e.t.svg} tipo={e.t.referencia} color={e.t.color} lineas={e.lineas} />
            ))}
          </div>
        </>
      )}
    </>
  );
}
