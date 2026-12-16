import { requerirRol } from '@/lib/auth';
import EtiquetasOrden from '@/components/EtiquetasOrden';

export const metadata = { title: 'QR de los rollos · Nauty Blue' };

// QR de las telas de un pedido, desde la verificación (verificador y administrador).
export default async function EtiquetasRecepcionPage({ params, searchParams }) {
  await requerirRol('ADMIN', 'VERIFICADOR');
  const { id } = await params;
  // Recién verificado el pedido: sale de una la pregunta de imprimir en la Brother.
  const { verificada } = await searchParams;
  return (
    <EtiquetasOrden
      id={id}
      volver={{ href: '/recepcion', texto: 'Volver a recepción' }}
      preguntarBrother={verificada === '1'}
    />
  );
}
