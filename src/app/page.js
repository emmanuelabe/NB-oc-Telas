import { redirect } from 'next/navigation';
import { obtenerSesion, inicioPara } from '@/lib/auth';

export default async function Inicio() {
  const sesion = await obtenerSesion();
  redirect(sesion ? inicioPara(sesion.rol) : '/login');
}
