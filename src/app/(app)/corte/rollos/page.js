import { redirect } from 'next/navigation';

// "Rollos en corte" ya no existe: lo que se usó de cada rollo se anota en la hoja de corte de cada orden
// de trabajo. Quien entre a la dirección vieja llega a las órdenes de trabajo.
export default function RollosEnCortePage() {
  redirect('/corte/trabajo');
}
