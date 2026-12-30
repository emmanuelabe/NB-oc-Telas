import DetalleOrden from './DetalleOrden';
import { requerirRol } from '@/lib/auth';

// Detalle de la orden abierto desde "Órdenes de compra".
export default async function DetalleOrdenPage({ params, searchParams }) {
  await requerirRol('ADMIN', 'USUARIO');
  const { id } = await params;
  const { creada, editada } = await searchParams;
  return <DetalleOrden id={id} creada={Boolean(creada)} editada={Boolean(editada)} volver={{ href: '/ordenes', texto: 'Volver a órdenes de compra' }} />;
}
