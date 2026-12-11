import { redirect } from 'next/navigation';

// La lista vieja de órdenes de corte ya no existe: cada hoja de corte es la de cierre de una orden de
// trabajo y se busca, con su ficha técnica, por OP o referencia.
export default async function OrdenesCortePage({ searchParams }) {
  const q = (await searchParams)?.q;
  redirect(typeof q === 'string' && q.trim() ? `/corte/fichas?q=${encodeURIComponent(q.trim().slice(0, 60))}` : '/corte/fichas');
}
