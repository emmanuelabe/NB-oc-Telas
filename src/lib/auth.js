import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { prisma } from './prisma';
import { SESSION_COOKIE, opcionesCookie, firmarToken, verificarToken, inicioPara, RUTA_CAMBIAR_CONTRASENA, RUTA_FUERA } from './session-token';

export { inicioPara };

export async function crearSesion(usuario) {
  const token = await firmarToken(usuario);
  const almacen = await cookies();
  almacen.set(SESSION_COOKIE, token, opcionesCookie());
}

export async function cerrarSesion() {
  const almacen = await cookies();
  almacen.delete(SESSION_COOKIE);
}

/**
 * ¿La sesión sigue valiendo? Se mira en la base: si el administrador desactivó al usuario o le cambió el
 * rol, sale de una vez. Se consulta una sola vez por página (cache).
 */
const sesionVigente = cache(async (token) => {
  const sesion = await verificarToken(token);
  if (!sesion) return null;
  const u = await prisma.usuario.findUnique({ where: { id: sesion.id }, select: { nombre: true, rol: true, activo: true, debeCambiarPassword: true } });
  if (!u?.activo || u.rol !== sesion.rol) return null;
  // Cambió la contraseña temporal en otro equipo: aquí debe ingresar otra vez con la nueva.
  if (sesion.cambiar && !u.debeCambiarPassword) return null;
  return { ...sesion, nombre: u.nombre, cambiar: u.debeCambiarPassword };
});

export async function obtenerSesion() {
  const almacen = await cookies();
  const token = almacen.get(SESSION_COOKIE)?.value;
  return token ? sesionVigente(token) : null;
}

/** Úsalo al inicio de toda página o acción protegida. */
export async function requerirSesion() {
  const sesion = await obtenerSesion();
  if (!sesion) redirect(RUTA_FUERA);
  return sesion;
}

/** Como requerirSesion, pero además exige que no tenga una contraseña temporal pendiente de cambio. */
export async function requerirSesionCompleta() {
  const sesion = await requerirSesion();
  if (sesion.cambiar) redirect(RUTA_CAMBIAR_CONTRASENA);
  return sesion;
}

/** Exige que el usuario tenga uno de los roles indicados. Úsalo en toda acción. */
export async function requerirRol(...roles) {
  const sesion = await requerirSesionCompleta();
  if (!roles.includes(sesion.rol)) redirect(inicioPara(sesion.rol));
  return sesion;
}

export const requerirAdmin = () => requerirRol('ADMIN');
