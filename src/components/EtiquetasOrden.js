import Link from 'next/link';
import { notFound } from 'next/navigation';
import { obtenerEtiquetasOrden } from '@/modules/recepcion/service';
import { qrRolloSvg, barrasRolloSvg } from '@/lib/qr';
import { formatoNumero, idRollo } from '@/lib/formato';
import EtiquetaQR from './EtiquetaQR';
import BotonImprimir from './BotonImprimir';

/**
 * Hoja de etiquetas QR de una orden: solo QR por rollo. Cada rollo recibido tiene su propio QR
 * (NB-ROLLO:<id>) con su tela, color, número y metros. Antes de verificar el pedido no hay
 * etiquetas, porque aún no se sabe cuántos rollos llegaron.
 */
export default async function EtiquetasOrden({ id, volver }) {
  const idNumero = Number(id);
  if (!Number.isInteger(idNumero) || idNumero <= 0) notFound();
  const datos = await obtenerEtiquetasOrden(idNumero);
  if (!datos) notFound();

  const telas = await Promise.all(
    datos.telas.map(async (t) => ({
      ...t,
      // Cada rollo recibido tiene su propio QR.
      rollos: await Promise.all(t.rollos.map(async (r) => ({ ...r, svg: await qrRolloSvg(r.id), barras: barrasRolloSvg(r.id) }))),
    })),
  );
  const etiquetas = telas.flatMap((t) =>
    t.rollos.length
      ? t.rollos.map((r) => ({
          clave: `${t.ordenDetalleId}-${r.numero}`,
          t,
          svg: r.svg,
          barras: r.barras,
          codigo: idRollo(r.id),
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
      : [],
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
          : '. Los QR salen cuando se verifique el pedido: uno por cada rollo que llegó.'}
      </p>

      {etiquetas.length === 0 ? (
        <div className="tarjeta vacio">
          {datos.fechaLlegada
            ? 'Esta orden no tiene rollos para etiquetar.'
            : 'Aún no hay QR: cada rollo tiene su propio QR, y salen cuando se verifica el pedido (al registrar los rollos que llegaron).'}
        </div>
      ) : (
        <>
          <div className="no-imprimir" style={{ marginBottom: '1rem' }}>
            <BotonImprimir />
            <span className="nota" style={{ marginLeft: '.75rem' }}>Consejo: en la ventana de impresión puedes escoger &quot;Guardar como PDF&quot;.</span>
          </div>
          <div className="hoja-etiquetas">
            {etiquetas.map((e) => (
              <EtiquetaQR key={e.clave} svg={e.svg} barras={e.barras} codigo={e.codigo} tipo={e.t.referencia} color={e.t.color} lineas={e.lineas} />
            ))}
          </div>
        </>
      )}
    </>
  );
}
