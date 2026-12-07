import Link from 'next/link';
import { notFound } from 'next/navigation';
import { obtenerEtiquetasOrden } from '@/modules/recepcion/service';
import { qrPedidoSvg, qrRolloSvg } from '@/lib/qr';
import { formatoNumero, idRollo } from '@/lib/formato';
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

  const telas = await Promise.all(
    datos.telas.map(async (t) => ({
      ...t,
      svg: await qrPedidoSvg(t.ordenDetalleId),
      // Cada rollo recibido tiene su propio QR.
      rollos: await Promise.all(t.rollos.map(async (r) => ({ ...r, svg: await qrRolloSvg(r.id) }))),
    })),
  );
  const etiquetas = telas.flatMap((t) =>
    t.rollos.length
      ? t.rollos.map((r) => ({
          clave: `${t.ordenDetalleId}-${r.numero}`,
          t,
          svg: r.svg,
          lineas: [
            `ID ${idRollo(r.id)} · rollo ${r.numero} de ${t.totalRollos ?? t.rollos.length}`,
            `${formatoNumero(r.metraje)} m`,
            // Si se devolvieron rollos de esta tela, la etiqueta lo dice (esos rollos no tienen QR).
            ...((t.totalRollos ?? 0) > t.rollos.length
              ? [`Recibida parcialmente: ${t.rollos.length} de ${t.totalRollos} rollos (${t.totalRollos - t.rollos.length} devuelto${t.totalRollos - t.rollos.length === 1 ? '' : 's'})`]
              : []),
            `OC ${datos.numero} · ${datos.proveedor}`,
            `Llegó: ${datos.fechaLlegada}`,
          ],
        }))
      : Array.from({ length: copias }, (_, k) => ({
          clave: `${t.ordenDetalleId}-${k}`,
          t,
          svg: t.svg,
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
        {datos.fechaLlegada
          ? ', una por cada rollo recibido: cada rollo tiene su propio QR. Al escanearlo la primera vez el rollo queda registrado en su tela; después solo muestra su información.'
          : '. Cada tela del pedido tiene su QR (según su color). Cuando el pedido se verifique, aquí saldrá un QR por cada rollo.'}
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
              <EtiquetaQR key={e.clave} svg={e.svg} tipo={e.t.referencia} color={e.t.color} lineas={e.lineas} />
            ))}
          </div>
        </>
      )}
    </>
  );
}
