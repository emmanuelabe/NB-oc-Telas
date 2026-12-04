// Catálogo de telas. Las telas se crean automáticamente al registrar una OC
// con una referencia nueva.
import { prisma } from '@/lib/prisma';

export function listarTelas({ busqueda = '' } = {}) {
  const q = busqueda.trim();
  return prisma.tela.findMany({
    where: q
      ? {
          OR: [
            { referencia: { contains: q, mode: 'insensitive' } },
            { nombre: { contains: q, mode: 'insensitive' } },
          ],
        }
      : undefined,
    orderBy: { referencia: 'asc' },
    select: { id: true, referencia: true, nombre: true, fotoUrl: true },
  });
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
