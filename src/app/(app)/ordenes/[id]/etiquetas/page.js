import { requerirRol } from '@/lib/auth';
import EtiquetasOrden from '@/components/EtiquetasOrden';

export const metadata = { title: 'QR de los rollos · Nauty Blue' };

// QR de los rollos de una orden verificada (un QR por rollo), desde el detalle de la orden.
export default async function EtiquetasOrdenPage({ params, searchParams }) {
  await requerirRol('ADMIN', 'USUARIO');
  const { id } = await params;
  const { copias } = await searchParams;
  const n = Math.min(60, Math.max(1, parseInt(typeof copias === 'string' ? copias : '', 10) || 1));
  return <EtiquetasOrden id={id} copias={n} volver={{ href: `/ordenes/${id}`, texto: 'Volver a la orden' }} />;
}
