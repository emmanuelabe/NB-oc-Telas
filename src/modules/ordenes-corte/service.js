// Acceso a datos de órdenes de corte. Solo este archivo habla con las tablas "ordenes_corte*".
import { prisma } from '@/lib/prisma';
import { aFechaDB, deFechaDB } from '@/lib/formato';
import { NUM_TRAZOS, totalesPorTalla, resumenTendido } from '@/lib/corte';

const numero = (v) => (v === null || v === undefined ? null : Number(v));

/** Convierte una orden de la base de datos al formato que usan las pantallas y los cálculos. */
function aPlano(o) {
  const trazos = Array.from({ length: NUM_TRAZOS }, (_, i) => {
    const t = o.trazos.find((x) => x.numero === i + 1);
    return { largo: numero(t?.largo), espigas: t?.espigas ?? '' };
  });
  const colores = o.colores
    .sort((a, b) => a.posicion - b.posicion)
    .map((c) => ({ color: c.color, tallas: c.tallas ?? {}, observacion: c.observacion ?? '' }));
  const tendidos = o.tendidos
    .sort((a, b) => a.posicion - b.posicion)
    .map((t) => ({
      tela: t.tela,
      color: t.color ?? '',
      metros: numero(t.metros),
      capas: Array.from({ length: NUM_TRAZOS }, (_, i) => (Array.isArray(t.capas) ? t.capas[i] ?? null : null)),
      retazo: numero(t.retazo),
      sesgo: numero(t.sesgo),
    }));
  return {
    id: o.id,
    fecha: deFechaDB(o.fecha),
    referencia: o.referencia,
    op: o.op,
    tela: o.tela ?? '',
    descripcion: o.descripcion ?? '',
    observaciones: o.observaciones ?? '',
    lotesDiferentes: o.lotesDiferentes,
    autorizadoPor: o.autorizadoPor ?? '',
    cortadores: o.cortadores
      .map((x) => ({ id: x.cortador.id, nombre: x.cortador.nombre, cargo: x.cortador.cargo }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre)),
    creadoPor: o.creadoPor?.nombre ?? null,
    creadoEn: o.creadoEn,
    actualizadoEn: o.actualizadoEn,
    colores,
    trazos,
    tendidos,
  };
}

const INCLUIR = {
  colores: true,
  trazos: true,
  tendidos: true,
  cortadores: { include: { cortador: { select: { id: true, nombre: true, cargo: true } } } },
  creadoPor: { select: { nombre: true } },
};

/** Lista de órdenes de corte (más recientes primero), con sus totales. */
export async function listarOrdenesCorte({ busqueda = '' } = {}) {
  const q = busqueda.trim();
  const ordenes = await prisma.ordenCorte.findMany({
    where: q
      ? {
          OR: [
            { op: { contains: q, mode: 'insensitive' } },
            { referencia: { contains: q, mode: 'insensitive' } },
            { tela: { contains: q, mode: 'insensitive' } },
            { descripcion: { contains: q, mode: 'insensitive' } },
          ],
        }
      : undefined,
    orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
    take: 200,
    include: INCLUIR,
  });
  return ordenes.map((o) => {
    const p = aPlano(o);
    return {
      ...p,
      prendas: totalesPorTalla(p.colores).total,
      resumen: resumenTendido(p.tendidos, p.trazos),
    };
  });
}

export async function obtenerOrdenCorte(id) {
  const o = await prisma.ordenCorte.findUnique({ where: { id }, include: INCLUIR });
  return o ? aPlano(o) : null;
}

/** Datos para guardar: encabezado + filas (las filas vacías ya vienen filtradas). */
function datosHijos(datos) {
  return {
    cortadores: { create: datos.cortadorIds.map((cortadorId) => ({ cortadorId })) },
    colores: {
      create: datos.colores.map((c, i) => ({
        posicion: i + 1,
        color: c.color,
        // Solo se guardan las tallas con cantidad.
        tallas: Object.fromEntries(Object.entries(c.tallas).filter(([, n]) => n)),
        observacion: c.observacion,
      })),
    },
    trazos: {
      create: datos.trazos
        .map((t, i) => ({ numero: i + 1, largo: t.largo || null, espigas: t.espigas }))
        .filter((t) => t.largo || t.espigas),
    },
    tendidos: {
      create: datos.tendidos.map((t, i) => ({
        posicion: i + 1,
        tela: t.tela,
        color: t.color,
        metros: t.metros,
        capas: t.capas,
        retazo: t.retazo,
        sesgo: t.sesgo,
      })),
    },
  };
}

const encabezado = (d) => ({
  fecha: aFechaDB(d.fecha),
  referencia: d.referencia,
  op: d.op,
  tela: d.tela,
  descripcion: d.descripcion,
  observaciones: d.observaciones,
  lotesDiferentes: d.lotesDiferentes,
  autorizadoPor: d.lotesDiferentes ? d.autorizadoPor : null,
});

async function cortadoresValidos(ids) {
  if (!ids.length) return true;
  return (await prisma.cortador.count({ where: { id: { in: ids } } })) === ids.length;
}

export async function crearOrdenCorte(usuarioId, datos) {
  if (!(await cortadoresValidos(datos.cortadorIds))) return { ok: false, errores: { cortadorIds: 'Algún cortador no existe' } };
  const orden = await prisma.ordenCorte.create({
    data: { ...encabezado(datos), creadoPorId: usuarioId, ...datosHijos(datos) },
  });
  return { ok: true, id: orden.id };
}

/** Actualiza la orden: el encabezado y reemplaza todas sus filas (colores, trazos y tendido). */
export async function actualizarOrdenCorte(id, datos) {
  if (!(await cortadoresValidos(datos.cortadorIds))) return { ok: false, errores: { cortadorIds: 'Algún cortador no existe' } };
  const existe = await prisma.ordenCorte.findUnique({ where: { id }, select: { id: true } });
  if (!existe) return { ok: false, errores: { general: 'La orden de corte no existe' } };
  await prisma.$transaction([
    prisma.ordenCorteCortador.deleteMany({ where: { ordenCorteId: id } }),
    prisma.ordenCorteColor.deleteMany({ where: { ordenCorteId: id } }),
    prisma.ordenCorteTrazo.deleteMany({ where: { ordenCorteId: id } }),
    prisma.ordenCorteTendido.deleteMany({ where: { ordenCorteId: id } }),
    prisma.ordenCorte.update({ where: { id }, data: { ...encabezado(datos), ...datosHijos(datos) } }),
  ]);
  return { ok: true, id };
}

export function eliminarOrdenCorte(id) {
  return prisma.ordenCorte.delete({ where: { id } });
}

/** Opciones para el formulario: cortadores activos y telas del catálogo (para autocompletar). */
export async function opcionesOrdenCorte() {
  const [cortadores, telas] = await Promise.all([
    prisma.cortador.findMany({ where: { activo: true }, orderBy: { nombre: 'asc' }, select: { id: true, nombre: true, cargo: true } }),
    prisma.tela.findMany({ where: { activa: true }, orderBy: [{ referencia: 'asc' }, { color: 'asc' }], select: { referencia: true, color: true } }),
  ]);
  return {
    cortadores,
    telas: [...new Set(telas.map((t) => t.referencia))],
    colores: [...new Set(telas.map((t) => t.color).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
  };
}

