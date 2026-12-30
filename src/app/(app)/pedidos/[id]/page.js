import { requerirRol } from '@/lib/auth';
import DetalleOrden from '@/app/(app)/ordenes/[id]/DetalleOrden';
import { SECCIONES_PEDIDOS } from '@/modules/ordenes-compra/service';

// Detalle de la orden abierto desde "Pedidos": se queda en esta sección y
// el botón de volver regresa a la misma pestaña (y página) de donde vino.
const NOMBRE_PESTANA = {
  PENDIENTE: 'Pendientes',
  POR_VERIFICAR: 'Por verificar',
  RECIBIDA: 'Recibidos',
  RECIBIDA_PARCIAL: 'Recibidos parcialmente',
  DEVUELTA: 'Devueltos',
  ANULADA: 'Anulados',
};

export default async function DetallePedidoPage({ params, searchParams }) {
  await requerirRol('ADMIN', 'USUARIO');
  const { id } = await params;
  const sp = await searchParams;
  const estado = SECCIONES_PEDIDOS.includes(sp.estado) ? sp.estado : null;
  const pagina = parseInt(typeof sp.pagina === 'string' ? sp.pagina : '', 10);

  const query = new URLSearchParams();
  if (estado) query.set('estado', estado);
  if (pagina > 1) query.set('pagina', String(pagina));
  const href = `/pedidos${query.toString() ? `?${query}` : ''}`;
  const texto = estado ? `Volver a ${NOMBRE_PESTANA[estado]}` : 'Volver a pedidos';

  return <DetalleOrden id={id} volver={{ href, texto }} />;
}
