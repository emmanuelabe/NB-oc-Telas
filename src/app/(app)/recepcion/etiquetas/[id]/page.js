import { requerirRol } from '@/lib/auth';
import EtiquetasOrden from '@/components/EtiquetasOrden';

export const metadata = { title: 'QR de los rollos · Nauty Blue' };

// QR de las telas de un pedido, desde la verificación (verificador y administrador).
export default async function EtiquetasRecepcionPage({ params }) {
  await requerirRol('ADMIN', 'VERIFICADOR');
  const { id } = await params;
  return (
    <EtiquetasOrden
      id={id}
      volver={{ href: '/recepcion', texto: 'Volver a recepción' }}
    />
  );
}
