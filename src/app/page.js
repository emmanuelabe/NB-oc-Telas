import { redirect } from 'next/navigation';
import { obtenerSesion, inicioPara } from '@/lib/auth';
import { RUTA_FUERA } from '@/lib/session-token';

export default async function Inicio() {
  const sesion = await obtenerSesion();
  redirect(sesion ? inicioPara(sesion.rol) : RUTA_FUERA);
}
