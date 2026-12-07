import { redirect } from 'next/navigation';

// El escaneo ahora se hace dentro de la verificación del pedido: esta dirección ya no se usa.
// (Se puede borrar la carpeta "recepcion/escanear".)
export default async function EscanearPedidoPage({ params }) {
  const { id } = await params;
  redirect(`/recepcion/${encodeURIComponent(id)}`);
}
