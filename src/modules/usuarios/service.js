import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';

export function listarUsuarios() {
  return prisma.usuario.findMany({
    orderBy: { nombre: 'asc' },
    select: { id: true, nombre: true, email: true, rol: true, activo: true, debeCambiarPassword: true },
  });
}

export async function crearUsuario({ nombre, email, password, rol }) {
  const existe = await prisma.usuario.findUnique({ where: { email } });
  if (existe) return { ok: false, errores: { email: 'Ya existe un usuario con ese correo' } };
  await prisma.usuario.create({
    // La contraseña la puso el administrador: el usuario debe cambiarla al entrar por primera vez.
    data: { nombre, email, rol, passwordHash: await bcrypt.hash(password, 10), debeCambiarPassword: true },
  });
  return { ok: true };
}

export function cambiarActivoUsuario(id, activo) {
  return prisma.usuario.update({ where: { id }, data: { activo } });
}

/** Devuelve el usuario si el correo y la contraseña son correctos y está activo. */
export async function autenticar(email, password) {
  const usuario = await prisma.usuario.findUnique({ where: { email } });
  if (!usuario || !usuario.activo) return null;
  const valida = await bcrypt.compare(password, usuario.passwordHash);
  return valida ? usuario : null;
}

/** El administrador pone una contraseña temporal; el usuario deberá cambiarla al iniciar sesión. */
export async function restablecerPassword(id, temporal) {
  const usuario = await prisma.usuario.findUnique({ where: { id } });
  if (!usuario) return { ok: false, error: 'El usuario no existe' };
  await prisma.usuario.update({
    where: { id },
    data: { passwordHash: await bcrypt.hash(temporal, 10), debeCambiarPassword: true },
  });
  return { ok: true, usuario };
}

/** El usuario cambia su propia contraseña (debe dar la actual). Devuelve el usuario actualizado. */
export async function cambiarPassword(id, actual, nueva) {
  const usuario = await prisma.usuario.findUnique({ where: { id } });
  if (!usuario || !usuario.activo) return { ok: false, errores: { actual: 'Usuario no válido' } };
  if (!(await bcrypt.compare(actual, usuario.passwordHash))) {
    return { ok: false, errores: { actual: 'La contraseña actual no es correcta' } };
  }
  if (await bcrypt.compare(nueva, usuario.passwordHash)) {
    return { ok: false, errores: { nueva: 'La nueva contraseña debe ser diferente a la actual' } };
  }
  const actualizado = await prisma.usuario.update({
    where: { id },
    data: { passwordHash: await bcrypt.hash(nueva, 10), debeCambiarPassword: false },
  });
  return { ok: true, usuario: actualizado };
}
