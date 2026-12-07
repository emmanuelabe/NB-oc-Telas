import { redirect } from 'next/navigation';

// Los QR ya no se imprimen desde la orden: están en la verificación y en Telas.
export default async function EtiquetasOrdenPage({ params }) {
  const { id } = await params;
  redirect(`/ordenes/${encodeURIComponent(id)}`);
}
