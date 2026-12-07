import { redirect } from 'next/navigation';

// El inventario ahora está junto con las telas, en "Telas e inventario".
// (Se puede borrar la carpeta "inventario".)
export default async function InventarioPage({ searchParams }) {
  const { tipo } = await searchParams;
  redirect(typeof tipo === 'string' ? `/telas?tipo=${encodeURIComponent(tipo)}` : '/telas');
}
