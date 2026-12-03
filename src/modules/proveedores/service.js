// Acceso a datos de proveedores. Solo este archivo habla con la tabla "proveedores".
import { prisma } from '@/lib/prisma';

export function listarProveedores({ soloActivos = false } = {}) {
  return prisma.proveedor.findMany({
    where: soloActivos ? { activo: true } : undefined,
    orderBy: { nombre: 'asc' },
  });
}

export function obtenerProveedor(id) {
  return prisma.proveedor.findUnique({ where: { id } });
}

export function crearProveedor(datos) {
  return prisma.proveedor.create({ data: datos });
}

export function actualizarProveedor(id, datos) {
  return prisma.proveedor.update({ where: { id }, data: datos });
}

export function cambiarActivoProveedor(id, activo) {
  return prisma.proveedor.update({ where: { id }, data: { activo } });
}
