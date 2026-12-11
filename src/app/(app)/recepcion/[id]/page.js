import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirRol } from '@/lib/auth';
import { obtenerPedidoPorVerificar } from '@/modules/recepcion/service';
import { guardarRecepcionAction } from '@/modules/recepcion/actions';
import { fechaHoy } from '@/lib/formato';
import RecepcionForm from './RecepcionForm';

export const metadata = { title: 'Verificar pedido · Nauty Blue' };

export default async function VerificarPedidoPage({ params }) {
  await requerirRol('ADMIN', 'VERIFICADOR');
  const { id } = await params;
  const idNumero = Number(id);
  if (!Number.isInteger(idNumero) || idNumero <= 0) notFound();

  const pedido = await obtenerPedidoPorVerificar(idNumero);

  return (
    <>
      <div className="encabezado">
        <h1>Verificar pedido {pedido?.numero ?? ''}</h1>
        <span style={{ display: 'flex', gap: '.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <Link href="/recepcion">← Volver</Link>
        </span>
      </div>
      {pedido ? (
        <RecepcionForm pedido={pedido} hoy={fechaHoy()} guardar={guardarRecepcionAction.bind(null, pedido.id)} />
      ) : (
        <div className="tarjeta">Esta orden ya fue verificada o no está pendiente.</div>
      )}
    </>
  );
}
