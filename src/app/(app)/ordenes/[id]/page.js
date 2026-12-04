import DetalleOrden from './DetalleOrden';

// Detalle de la orden abierto desde "Órdenes de compra".
export default async function DetalleOrdenPage({ params, searchParams }) {
  const { id } = await params;
  const { creada } = await searchParams;
  return <DetalleOrden id={id} creada={Boolean(creada)} volver={{ href: '/ordenes', texto: 'Volver a órdenes de compra' }} />;
}
