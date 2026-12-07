import { requerirRol } from '@/lib/auth';
import EtiquetasOrden from '@/components/EtiquetasOrden';

export const metadata = { title: 'QR de las telas · Nauty Blue' };

// QR de las telas de un pedido, desde la verificación (verificador y administrador).
export default async function EtiquetasRecepcionPage({ params, searchParams }) {
  await requerirRol('ADMIN', 'VERIFICADOR');
  const { id } = await params;
  const { copias } = await searchParams;
  const n = Math.min(60, Math.max(1, parseInt(typeof copias === 'string' ? copias : '', 10) || 1));
  return (
    <EtiquetasOrden
      id={id}
      copias={n}
      volver={{ href: '/recepcion', texto: 'Volver a recepción' }}
    />
  );
}
