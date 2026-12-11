import { requerirRol } from '@/lib/auth';
import EtiquetasOrden from '@/components/EtiquetasOrden';

export const metadata = { title: 'QR de los rollos · Nauty Blue' };

// QR de los rollos de una orden verificada (un QR por rollo), desde el detalle de la orden.
export default async function EtiquetasOrdenPage({ params }) {
  await requerirRol('ADMIN', 'USUARIO');
  const { id } = await params;
  return <EtiquetasOrden id={id} volver={{ href: `/ordenes/${id}`, texto: 'Volver a la orden' }} />;
}
