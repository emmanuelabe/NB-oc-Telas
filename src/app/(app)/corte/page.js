import { redirect } from 'next/navigation';

// Inicio del área de corte: las órdenes de corte.
export default function CortePage() {
  redirect('/corte/ordenes');
}
