import { prisma } from '@/lib/prisma';

// Cuántos días se avisa una ficha técnica nueva que la persona no ha abierto.
export const DIAS_AVISO_FICHA = 7;

/**
 * Fichas técnicas (órdenes de trabajo) que llegaron hace poco y esta persona aún no ha visto:
 * las que leyó el agente de la carpeta FICHAS o montó alguien más en la página.
 * Solo las pendientes (nadie la ha iniciado), igual que el número del menú.
 */
export async function fichasNuevas(usuarioId) {
  const desde = new Date(Date.now() - DIAS_AVISO_FICHA * 24 * 60 * 60 * 1000);
  const filas = await prisma.ordenTrabajo.findMany({
    where: {
      estado: 'PENDIENTE', // en cuanto alguien la inicia deja de ser nueva
      creadoEn: { gte: desde },
      OR: [{ creadoPorId: null }, { creadoPorId: { not: usuarioId } }],
      vistas: { none: { usuarioId } },
    },
    orderBy: { creadoEn: 'desc' },
    take: 20,
    select: { id: true, op: true, referencia: true, creadoEn: true },
  });
  return filas.map((f) => ({ ...f, creadoEn: f.creadoEn.toISOString() }));
}

/** La persona ya vio estas fichas: dejan de salir en su aviso. */
export async function marcarFichasVistas(usuarioId, ids = []) {
  const limpios = [...new Set(ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (!limpios.length) return 0;
  const existen = await prisma.ordenTrabajo.findMany({ where: { id: { in: limpios } }, select: { id: true } });
  const r = await prisma.fichaVista.createMany({
    data: existen.map((o) => ({ usuarioId, ordenTrabajoId: o.id })),
    skipDuplicates: true,
  });
  return r.count;
}
