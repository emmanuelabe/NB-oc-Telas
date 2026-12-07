import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirRol } from '@/lib/auth';
import { obtenerPedidoPorVerificar } from '@/modules/recepcion/service';
import { guardarRecepcionAction } from '@/modules/recepcion/actions';
import { fechaHoy } from '@/lib/formato';
import { qrPedidoSvg } from '@/lib/qr';
import RecepcionForm from './RecepcionForm';

export const metadata = { title: 'Verificar pedido · Nauty Blue' };

export default async function VerificarPedidoPage({ params }) {
  await requerirRol('ADMIN', 'VERIFICADOR');
  const { id } = await params;
  const idNumero = Number(id);
  if (!Number.isInteger(idNumero) || idNumero <= 0) notFound();

  const pedido = await obtenerPedidoPorVerificar(idNumero);
  // QR de cada tela del pedido (distingue referencia, color y pedido).
  const qrs = pedido
    ? Object.fromEntries(await Promise.all(pedido.detalles.map(async (d) => [d.id, await qrPedidoSvg(d.id)])))
    : {};

  return (
    <>
      <div className="encabezado">
        <h1>Verificar pedido {pedido?.numero ?? ''}</h1>
        <span style={{ display: 'flex', gap: '.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
          {pedido && (
            <a href={`/recepcion/etiquetas/${pedido.id}`} target="_blank" rel="noreferrer" className="boton secundario pequeno">
              🏷 Ver e imprimir QR de las telas
            </a>
          )}
          <Link href="/recepcion">← Volver</Link>
        </span>
      </div>
      {pedido ? (
        <RecepcionForm pedido={pedido} hoy={fechaHoy()} guardar={guardarRecepcionAction.bind(null, pedido.id)} qrs={qrs} />
      ) : (
        <div className="tarjeta">Esta orden ya fue verificada o no está pendiente.</div>
      )}
    </>
  );
}
