// Acceso a datos de proveedores. Solo este archivo habla con la tabla "proveedores".
import { prisma } from '@/lib/prisma';
import { generarPrefijo } from '@/lib/reglas';

export function listarProveedores({ soloActivos = false } = {}) {
  return prisma.proveedor.findMany({
    where: soloActivos ? { activo: true } : undefined,
    orderBy: { nombre: 'asc' },
  });
}

export function obtenerProveedor(id) {
  return prisma.proveedor.findUnique({ where: { id } });
}

/** Prefijo libre: si "FAT" ya existe prueba "FAT2", "FAT3"... */
async function prefijoDisponible(base) {
  for (let n = 1; n < 100; n++) {
    const candidato = n === 1 ? base : `${base}${n}`;
    const existe = await prisma.proveedor.findUnique({ where: { prefijo: candidato } });
    if (!existe) return candidato;
  }
  throw new Error('No se encontró un prefijo disponible');
}

async function prefijoOcupado(prefijo, excluirId = null) {
  const existe = await prisma.proveedor.findUnique({ where: { prefijo } });
  return Boolean(existe && existe.id !== excluirId);
}

/** Crea el proveedor. Si no se da prefijo, se genera a partir del nombre. */
export async function crearProveedor({ prefijo, ...datos }) {
  if (prefijo && (await prefijoOcupado(prefijo))) {
    return { ok: false, errores: { prefijo: `El prefijo ${prefijo} ya lo usa otro proveedor` } };
  }
  const final = prefijo || (await prefijoDisponible(generarPrefijo(datos.nombre)));
  const proveedor = await prisma.proveedor.create({ data: { ...datos, prefijo: final } });
  return { ok: true, proveedor };
}

/** Actualiza el proveedor. Si el prefijo viene vacío se conserva el actual. */
export async function actualizarProveedor(id, { prefijo, ...datos }) {
  if (prefijo && (await prefijoOcupado(prefijo, id))) {
    return { ok: false, errores: { prefijo: `El prefijo ${prefijo} ya lo usa otro proveedor` } };
  }
  const proveedor = await prisma.proveedor.update({ where: { id }, data: { ...datos, ...(prefijo && { prefijo }) } });
  return { ok: true, proveedor };
}

export function cambiarActivoProveedor(id, activo) {
  return prisma.proveedor.update({ where: { id }, data: { activo } });
}
