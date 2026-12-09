// Acceso a datos de cortadores. Solo este archivo habla con la tabla "cortadores".
import { prisma } from '@/lib/prisma';

export function listarCortadores({ soloActivos = false } = {}) {
  return prisma.cortador.findMany({
    where: soloActivos ? { activo: true } : undefined,
    orderBy: [{ activo: 'desc' }, { nombre: 'asc' }],
  });
}

export function obtenerCortador(id) {
  return prisma.cortador.findUnique({ where: { id } });
}

async function documentoOcupado(documento, excluirId = null) {
  const existe = await prisma.cortador.findUnique({ where: { documento } });
  return existe && existe.id !== excluirId ? existe : null;
}

export async function crearCortador(datos) {
  const otro = await documentoOcupado(datos.documento);
  if (otro) return { ok: false, errores: { documento: `Ese documento ya está registrado (${otro.nombre})` } };
  const cortador = await prisma.cortador.create({ data: datos });
  return { ok: true, cortador };
}

export async function actualizarCortador(id, datos) {
  const otro = await documentoOcupado(datos.documento, id);
  if (otro) return { ok: false, errores: { documento: `Ese documento ya está registrado (${otro.nombre})` } };
  const cortador = await prisma.cortador.update({ where: { id }, data: datos });
  return { ok: true, cortador };
}

export function cambiarActivoCortador(id, activo) {
  return prisma.cortador.update({ where: { id }, data: { activo } });
}
