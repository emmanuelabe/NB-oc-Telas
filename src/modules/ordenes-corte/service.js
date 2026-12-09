// Acceso a datos de órdenes de corte. Solo este archivo habla con las tablas "ordenes_corte*".
import { prisma } from '@/lib/prisma';
import { aFechaDB, deFechaDB, idRollo, idRolloSinOc } from '@/lib/formato';
import { totalesPorTalla, resumenTendido } from '@/lib/corte';

const numero = (v) => (v === null || v === undefined ? null : Number(v));

// Datos de un rollo que se piden para el tendido (de pedido y sin OC).
const SELECT_ROLLO = {
  id: true,
  numero: true,
  metraje: true,
  devuelto: true,
  registro: { select: { escaneadoEn: true } },
  detalle: {
    select: {
      resultado: true,
      recepcion: { select: { fechaLlegada: true } },
      _count: { select: { rollos: true } },
      ordenDetalle: {
        select: {
          tela: { select: { referencia: true, color: true } },
          orden: { select: { numero: true, estado: true, proveedor: { select: { nombre: true } } } },
        },
      },
    },
  },
  // Órdenes de corte en las que ya se usó (rollo -> fila del tendido -> orden).
  tendidosCorte: { select: { tendido: { select: { orden: { select: { id: true, op: true } } } } } },
};
const SELECT_SIN_OC = {
  id: true,
  metraje: true,
  observacion: true,
  solicitadoEn: true,
  registro: { select: { escaneadoEn: true } },
  tela: { select: { referencia: true, color: true } },
  // Órdenes de corte en las que ya se usó (rollo -> fila del tendido -> orden).
  tendidosCorte: { select: { tendido: { select: { orden: { select: { id: true, op: true } } } } } },
};

/** Rollo de pedido -> { tipo, id, codigo, tela, color, metros, pedido, proveedor, numero, total, usadoEn } */
const rolloPedido = (r) => ({
  tipo: 'R',
  id: r.id,
  codigo: idRollo(r.id),
  tela: r.detalle.ordenDetalle.tela.referencia,
  color: r.detalle.ordenDetalle.tela.color ?? '',
  metros: Number(r.metraje),
  pedido: r.detalle.ordenDetalle.orden.numero,
  proveedor: r.detalle.ordenDetalle.orden.proveedor.nombre,
  numero: r.numero,
  total: r.detalle._count.rollos,
  llegada: r.detalle.recepcion ? deFechaDB(r.detalle.recepcion.fechaLlegada) : null,
  registradoEn: r.registro?.escaneadoEn?.toISOString() ?? null,
  usadoEn: r.tendidosCorte.map((t) => t.tendido.orden),
});
const rolloSinOc = (r) => ({
  tipo: 'SOC',
  id: r.id,
  codigo: idRolloSinOc(r.id),
  tela: r.tela.referencia,
  color: r.tela.color ?? '',
  metros: numero(r.metraje),
  pedido: null,
  proveedor: null,
  numero: null,
  total: null,
  solicitadoEn: r.solicitadoEn.toISOString(),
  observacion: r.observacion ?? null,
  registradoEn: r.registro?.escaneadoEn?.toISOString() ?? null,
  usadoEn: r.tendidosCorte.map((t) => t.tendido.orden),
});

/** Convierte una orden de la base de datos al formato que usan las pantallas y los cálculos. */
function aPlano(o) {
  // Cantidad de trazos de la orden: el mayor entre los trazos guardados y las capas del tendido.
  const numTrazos = Math.max(
    0,
    ...o.trazos.map((t) => t.numero),
    ...o.tendidos.map((t) => (Array.isArray(t.capas) ? t.capas.length : 0)),
  );
  const trazos = Array.from({ length: numTrazos }, (_, i) => {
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
      capas: Array.from({ length: numTrazos }, (_, i) => (Array.isArray(t.capas) ? t.capas[i] ?? null : null)),
      retazo: numero(t.retazo),
      // Rollos del inventario de esta tela (sus metros se suman).
      rollos: (t.rollos ?? [])
        .sort((a, b) => a.posicion - b.posicion)
        .map((x) => (x.recepcionRollo ? rolloPedido(x.recepcionRollo) : rolloSinOc(x.rolloSinOc))),
    }));
  return {
    id: o.id,
    fecha: deFechaDB(o.fecha),
    referencia: o.referencia,
    op: o.op,
    tela: o.tela ?? '',
    color: o.color ?? '',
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
  tendidos: {
    include: { rollos: { include: { recepcionRollo: { select: SELECT_ROLLO }, rolloSinOc: { select: SELECT_SIN_OC } } } },
  },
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
        rollos: {
          create: t.rollos.map((r, k) => ({
            posicion: k + 1,
            recepcionRolloId: r.tipo === 'R' ? r.id : null,
            rolloSinOcId: r.tipo === 'SOC' ? r.id : null,
          })),
        },
      })),
    },
  };
}

const encabezado = (d) => ({
  fecha: aFechaDB(d.fecha),
  referencia: d.referencia,
  op: d.op,
  tela: d.tela,
  color: d.color,
  descripcion: d.descripcion,
  observaciones: d.observaciones,
  lotesDiferentes: d.lotesDiferentes,
  autorizadoPor: d.lotesDiferentes ? d.autorizadoPor : null,
});

async function cortadoresValidos(ids) {
  if (!ids.length) return true;
  return (await prisma.cortador.count({ where: { id: { in: ids } } })) === ids.length;
}

/**
 * Revisa que los rollos del tendido existan y no se hayan devuelto al proveedor. Si todos los rollos
 * de una tela tienen metros, los metros de esa tela quedan como la suma de sus rollos.
 */
async function revisarRollos(tendidos) {
  const errores = [];
  for (const [i, t] of tendidos.entries()) {
    if (!t.rollos.length) continue;
    let suma = 0;
    let todosConMetros = true;
    for (const r of t.rollos) {
      if (r.tipo === 'R') {
        const x = await prisma.recepcionRollo.findUnique({
          where: { id: r.id },
          select: { metraje: true, devuelto: true, detalle: { select: { resultado: true } } },
        });
        if (!x) errores.push(`Tela ${i + 1}: el rollo ${idRollo(r.id)} no existe`);
        else if (x.devuelto || x.detalle.resultado === 'DEVUELTA') errores.push(`Tela ${i + 1}: el rollo ${idRollo(r.id)} se devolvió al proveedor`);
        else suma += Number(x.metraje);
      } else {
        const x = await prisma.rolloSinOc.findUnique({ where: { id: r.id }, select: { metraje: true } });
        if (!x) errores.push(`Tela ${i + 1}: el rollo ${idRolloSinOc(r.id)} no existe`);
        else if (x.metraje === null) todosConMetros = false;
        else suma += Number(x.metraje);
      }
    }
    if (todosConMetros) t.metros = Math.round(suma * 100) / 100;
  }
  return errores;
}

/** La referencia debe ser la de una tela del catálogo (se permite conservar la que ya tenía la orden). */
async function referenciaValida(referencia, actual = null) {
  if (referencia === actual) return true;
  return Boolean(await prisma.tela.findFirst({ where: { referencia }, select: { id: true } }));
}

export async function crearOrdenCorte(usuarioId, datos) {
  if (!(await referenciaValida(datos.referencia))) return { ok: false, errores: { referencia: 'Esa referencia no es una tela del catálogo' } };
  if (!(await cortadoresValidos(datos.cortadorIds))) return { ok: false, errores: { cortadorIds: 'Algún cortador no existe' } };
  const malos = await revisarRollos(datos.tendidos);
  if (malos.length) return { ok: false, errores: Object.fromEntries(malos.map((m, k) => [`rollo${k}`, m])) };
  const orden = await prisma.ordenCorte.create({
    data: { ...encabezado(datos), creadoPorId: usuarioId, ...datosHijos(datos) },
  });
  return { ok: true, id: orden.id };
}

/** Actualiza la orden: el encabezado y reemplaza todas sus filas (colores, trazos y tendido). */
export async function actualizarOrdenCorte(id, datos) {
  if (!(await cortadoresValidos(datos.cortadorIds))) return { ok: false, errores: { cortadorIds: 'Algún cortador no existe' } };
  const malos = await revisarRollos(datos.tendidos);
  if (malos.length) return { ok: false, errores: Object.fromEntries(malos.map((m, k) => [`rollo${k}`, m])) };
  const existe = await prisma.ordenCorte.findUnique({ where: { id }, select: { id: true, referencia: true } });
  if (!existe) return { ok: false, errores: { general: 'La orden de corte no existe' } };
  if (!(await referenciaValida(datos.referencia, existe.referencia)))
    return { ok: false, errores: { referencia: 'Esa referencia no es una tela del catálogo' } };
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

/**
 * Opciones para el formulario: cortadores activos, telas del catálogo (para autocompletar) y los
 * rollos del inventario (de pedidos recibidos y sin OC) para el tendido por rollo.
 */
export async function opcionesOrdenCorte() {
  const [cortadores, telas, rollos, sinOc] = await Promise.all([
    prisma.cortador.findMany({ where: { activo: true }, orderBy: { nombre: 'asc' }, select: { id: true, nombre: true, cargo: true } }),
    prisma.tela.findMany({ where: { activa: true }, orderBy: [{ referencia: 'asc' }, { color: 'asc' }], select: { referencia: true, color: true } }),
    // Rollos que entraron al inventario: no devueltos, de telas aceptadas en pedidos recibidos.
    prisma.recepcionRollo.findMany({
      where: {
        devuelto: false,
        detalle: {
          resultado: 'ACEPTADA',
          ordenDetalle: { orden: { estado: { in: ['RECIBIDA', 'RECIBIDA_PARCIAL', 'POR_VERIFICAR'] } } },
        },
      },
      orderBy: { id: 'desc' },
      take: 2000,
      select: SELECT_ROLLO,
    }),
    prisma.rolloSinOc.findMany({ orderBy: { id: 'desc' }, take: 500, select: SELECT_SIN_OC }),
  ]);
  return {
    cortadores,
    telas: [...new Set(telas.map((t) => t.referencia))],
    // Cada tela del catálogo (referencia + color): en el tendido solo se escogen las de la referencia de la orden.
    catalogo: telas.map((t) => ({ referencia: t.referencia, color: t.color ?? '' })),
    colores: [...new Set(telas.map((t) => t.color).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    rollos: [...rollos.map(rolloPedido), ...sinOc.map(rolloSinOc)],
  };
}

