// Catálogo de telas. Las telas se crean automáticamente al registrar una OC
// con una referencia nueva.
import { prisma } from '@/lib/prisma';

export function listarTelas({ busqueda = '', soloActivas = false } = {}) {
  const q = busqueda.trim();
  const where = {};
  if (soloActivas) where.activa = true;
  if (q) {
    where.OR = [
      { referencia: { contains: q, mode: 'insensitive' } },
      { nombre: { contains: q, mode: 'insensitive' } },
    ];
  }
  return prisma.tela.findMany({
    where,
    // Primero las habilitadas, luego las deshabilitadas.
    orderBy: [{ activa: 'desc' }, { referencia: 'asc' }],
    select: { id: true, referencia: true, nombre: true, fotoUrl: true, activa: true },
  });
}

/** Habilita o deshabilita una tela. */
export function cambiarActivaTela(id, activa) {
  return prisma.tela.update({ where: { id }, data: { activa } });
}

/** Normaliza la referencia para evitar duplicados como "ab-10" y "AB-10". */
export const normalizarReferencia = (ref) => String(ref).trim().toUpperCase();

/** Cambia la foto de la tela y devuelve la ruta de la foto anterior (para borrarla). */
export async function cambiarFotoTela(id, fotoUrl) {
  const tela = await prisma.tela.findUnique({ where: { id }, select: { fotoUrl: true } });
  if (!tela) return { ok: false, error: 'La tela no existe' };
  await prisma.tela.update({ where: { id }, data: { fotoUrl } });
  return { ok: true, fotoAnterior: tela.fotoUrl };
}

/** Crea una tela en el catálogo (sin necesidad de una orden de compra). */
export async function crearTela({ referencia, nombre }, fotoUrl = null) {
  const existe = await prisma.tela.findUnique({ where: { referencia } });
  if (existe) {
    const extra = existe.activa ? '' : ' (está deshabilitada: puedes habilitarla en la lista)';
    return { ok: false, errores: { referencia: `Ya existe una tela con la referencia ${referencia}${extra}` } };
  }
  const tela = await prisma.tela.create({ data: { referencia, nombre, fotoUrl } });
  return { ok: true, tela };
}
