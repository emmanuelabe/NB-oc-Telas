import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';

export function listarUsuarios() {
  return prisma.usuario.findMany({
    orderBy: { nombre: 'asc' },
    select: { id: true, nombre: true, email: true, rol: true, activo: true },
  });
}

export async function crearUsuario({ nombre, email, password, rol }) {
  const existe = await prisma.usuario.findUnique({ where: { email } });
  if (existe) return { ok: false, errores: { email: 'Ya existe un usuario con ese correo' } };
  await prisma.usuario.create({
    data: { nombre, email, rol, passwordHash: await bcrypt.hash(password, 10) },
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
