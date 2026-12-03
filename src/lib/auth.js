import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SESSION_COOKIE, SESSION_HORAS, firmarToken, verificarToken, inicioPara } from './session-token';

export { inicioPara };

export async function crearSesion(usuario) {
  const token = await firmarToken(usuario);
  const almacen = await cookies();
  almacen.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === 'true',
    path: '/',
    maxAge: SESSION_HORAS * 60 * 60,
  });
}

export async function cerrarSesion() {
  const almacen = await cookies();
  almacen.delete(SESSION_COOKIE);
}

export async function obtenerSesion() {
  const almacen = await cookies();
  const token = almacen.get(SESSION_COOKIE)?.value;
  return token ? verificarToken(token) : null;
}

/** Úsalo al inicio de toda página o acción protegida. */
export async function requerirSesion() {
  const sesion = await obtenerSesion();
  if (!sesion) redirect('/login');
  return sesion;
}

/** Exige que el usuario tenga uno de los roles indicados. Úsalo en toda acción. */
export async function requerirRol(...roles) {
  const sesion = await requerirSesion();
  if (!roles.includes(sesion.rol)) redirect(inicioPara(sesion.rol));
  return sesion;
}

export const requerirAdmin = () => requerirRol('ADMIN');
