import { redirect } from 'next/navigation';

// Inicio del área de corte (por ahora: el registro de cortadores).
export default function CortePage() {
  redirect('/corte/cortadores');
}
