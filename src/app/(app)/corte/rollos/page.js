import { redirect } from 'next/navigation';

// "Rollos en corte" ya no existe: lo que se usó de cada rollo se anota en la misma orden de corte.
// Quien entre a la dirección vieja ve las órdenes que tienen rollos sin anotar.
export default function RollosEnCortePage() {
  redirect('/corte/ordenes?pendientes=1');
}
