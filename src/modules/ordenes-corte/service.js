// Acceso a datos de órdenes de corte. Solo este archivo habla con las tablas "ordenes_corte*".
import { prisma } from '@/lib/prisma';
import { aFechaDB, deFechaDB, idRollo, idRolloSinOc } from '@/lib/formato';
import { totalesPorTalla, resumenTendido, codigoOrdenCorte } from '@/lib/corte';
import { SALIDAS_PARA_SALDO, metrosParaOrden } from '@/modules/salidas-rollo/saldo';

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
  // Salidas a corte: de ahí salen los metros que le quedan.
  salidas: SALIDAS_PARA_SALDO,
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
  // Salidas a corte: de ahí salen los metros que le quedan.
  salidas: SALIDAS_PARA_SALDO,
};

/**
 * Rollo de pedido -> { tipo, id, codigo, tela, color, metros, llegoCon, pedido, proveedor, numero, total, usadoEn }
 * metros: lo que cuenta en el tendido de la orden `ordenId` (si salió para ella, con lo que salió;
 * si no, lo que le queda). llegoCon: los metros con que llegó.
 */
const rolloPedido = (r, ordenId = null) => ({
  tipo: 'R',
  id: r.id,
  codigo: idRollo(r.id),
  tela: r.detalle.ordenDetalle.tela.referencia,
  color: r.detalle.ordenDetalle.tela.color ?? '',
  metros: metrosParaOrden(r.metraje, r.salidas, ordenId),
  llegoCon: Number(r.metraje),
  pedido: r.detalle.ordenDetalle.orden.numero,
  proveedor: r.detalle.ordenDetalle.orden.proveedor.nombre,
  numero: r.numero,
  total: r.detalle._count.rollos,
  llegada: r.detalle.recepcion ? deFechaDB(r.detalle.recepcion.fechaLlegada) : null,
  registradoEn: r.registro?.escaneadoEn?.toISOString() ?? null,
  usadoEn: r.tendidosCorte.map((t) => t.tendido.orden),
});
const rolloSinOc = (r, ordenId = null) => ({
  tipo: 'SOC',
  id: r.id,
  codigo: idRolloSinOc(r.id),
  tela: r.tela.referencia,
  color: r.tela.color ?? '',
  metros: metrosParaOrden(r.metraje, r.salidas, ordenId),
  llegoCon: numero(r.metraje),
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
    .map((c) => ({ tela: c.tela ?? '', color: c.color, tallas: c.tallas ?? {}, observacion: c.observacion ?? '' }));
  const tendidos = o.tendidos
    .sort((a, b) => a.posicion - b.posicion)
    .map((t) => ({
      tela: t.tela,
      color: t.color ?? '',
      metros: numero(t.metros),
      capas: Array.from({ length: numTrazos }, (_, i) => (Array.isArray(t.capas) ? t.capas[i] ?? null : null)),
      retazo: numero(t.retazo),
      // Rollos del inventario de esta tela (sus metros se suman): los que tenía para esta orden.
      rollos: (t.rollos ?? [])
        .sort((a, b) => a.posicion - b.posicion)
        .map((x) => (x.recepcionRollo ? rolloPedido(x.recepcionRollo, o.id) : rolloSinOc(x.rolloSinOc, o.id))),
    }));
  return {
    id: o.id,
    fecha: deFechaDB(o.fecha),
    referencia: o.referencia,
    op: o.op,
    tela: o.tela ?? '',
    // Telas de la orden: se guardan como texto "SATIN, LICRA".
    telas: (o.tela ?? '').split(',').map((t) => t.trim()).filter(Boolean),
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
    // ID único de la orden (OP + referencia) y temporizador del corte.
    codigo: codigoOrdenCorte(o.op, o.referencia),
    tiempoSegundos: o.tiempoSegundos ?? 0,
    cronometroDesde: o.cronometroDesde ? o.cronometroDesde.toISOString() : null,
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
/**
 * Lista y búsqueda de órdenes de corte (más recientes primero). Filtros (todos opcionales y se combinan):
 * - busqueda: texto libre (ID "11954-LICRA", OP, referencia, tela, color o descripción)
 * - codigo: ID u OP (ej. "11954-LICRA" o "11954")
 * - referencia: referencia de la tela, exacta (ej. LICRA)
 * - color: color de la orden, de sus prendas o de sus telas del tendido (contiene)
 * - desde / hasta: fecha de la orden de corte (AAAA-MM-DD)
 * - cortadorId: órdenes en las que trabajó ese cortador
 */
export async function listarOrdenesCorte({ busqueda = '', codigo = '', referencia = '', color = '', desde = '', hasta = '', cortadorId = null } = {}) {
  const contiene = (v) => ({ contains: v, mode: 'insensitive' });
  // El ID único "OP-REFERENCIA": se prueba cada guion como separador.
  const porId = (texto) => {
    const lista = [];
    for (let k = texto.indexOf('-'); k > 0; k = texto.indexOf('-', k + 1)) {
      lista.push({
        op: { equals: texto.slice(0, k).trim(), mode: 'insensitive' },
        referencia: { equals: texto.slice(k + 1).trim(), mode: 'insensitive' },
      });
    }
    return lista;
  };
  const filtros = [];
  const q = busqueda.trim();
  if (q) {
    filtros.push({
      OR: [
        ...porId(q),
        { op: contiene(q) },
        { referencia: contiene(q) },
        { tela: contiene(q) },
        { color: contiene(q) },
        { descripcion: contiene(q) },
      ],
    });
  }
  const c = codigo.trim();
  if (c) filtros.push({ OR: [...porId(c), { op: { equals: c, mode: 'insensitive' } }] });
  if (referencia.trim()) filtros.push({ referencia: { equals: referencia.trim(), mode: 'insensitive' } });
  const col = color.trim();
  if (col) {
    filtros.push({
      OR: [
        { color: contiene(col) },
        { colores: { some: { color: contiene(col) } } },
        { tendidos: { some: { color: contiene(col) } } },
      ],
    });
  }
  const fDesde = aFechaDB(desde);
  const fHasta = aFechaDB(hasta);
  if (fDesde || fHasta) filtros.push({ fecha: { ...(fDesde ? { gte: fDesde } : {}), ...(fHasta ? { lte: fHasta } : {}) } });
  if (cortadorId) filtros.push({ cortadores: { some: { cortadorId } } });

  const ordenes = await prisma.ordenCorte.findMany({
    where: filtros.length ? { AND: filtros } : undefined,
    orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
    take: 300,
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
        tela: c.tela,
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
  tela: d.telas.join(', '),
  color: d.color,
  descripcion: d.descripcion,
  observaciones: d.observaciones,
  lotesDiferentes: d.lotesDiferentes,
  autorizadoPor: d.lotesDiferentes ? d.autorizadoPor : null,
  tiempoSegundos: d.tiempoSegundos,
  cronometroDesde: d.cronometroDesde ? new Date(d.cronometroDesde) : null,
});

/**
 * Revisa las telas de la orden y las prendas: cada tela debe existir en el catálogo y cada color
 * de las prendas debe ser uno de los guardados para su tela (ej. si SATIN solo tiene Verde, solo Verde).
 */
async function revisarTelas(datos) {
  const catalogo = await prisma.tela.findMany({ where: { referencia: { in: datos.telas } }, select: { referencia: true, color: true } });
  const errores = {};
  for (const t of datos.telas) {
    if (!catalogo.some((x) => x.referencia === t)) errores[`tela-${t}`] = `La tela ${t} no está en el catálogo de telas`;
  }
  datos.colores.forEach((c, i) => {
    if (catalogo.some((x) => x.referencia === c.tela) && !catalogo.some((x) => x.referencia === c.tela && (x.color ?? '') === c.color)) {
      errores[`color-${i}`] = `Color ${i + 1}: ${c.tela} no tiene el color ${c.color} en el catálogo`;
    }
  });
  return Object.keys(errores).length ? errores : null;
}

/** ¿Ya hay otra orden de corte con esa OP y referencia? (son el ID único). */
async function idRepetido(op, referencia, excluirId = null) {
  const otra = await prisma.ordenCorte.findUnique({ where: { op_referencia: { op, referencia } }, select: { id: true } });
  return otra && otra.id !== excluirId ? { codigo: `Ya existe una orden de corte con el ID ${codigoOrdenCorte(op, referencia)} (OP ${op} y referencia ${referencia})` } : null;
}

// Si dos personas guardan la misma OP + referencia al mismo tiempo, la base de datos rechaza la segunda.
const esIdRepetido = (e) => e?.code === 'P2002';
const mensajeIdRepetido = (d) => ({ codigo: `Ya existe una orden de corte con el ID ${codigoOrdenCorte(d.op, d.referencia)}` });

async function cortadoresValidos(ids) {
  if (!ids.length) return true;
  return (await prisma.cortador.count({ where: { id: { in: ids } } })) === ids.length;
}

/**
 * Revisa que los rollos del tendido existan y no se hayan devuelto al proveedor. Si todos los rollos
 * de una tela tienen metros, los metros de esa tela quedan como la suma de sus rollos: lo que le queda
 * a cada rollo, o con lo que salió de bodega si ya salió para esta orden (`ordenId` al editar).
 */
async function revisarRollos(tendidos, ordenId = null) {
  const errores = [];
  for (const [i, t] of tendidos.entries()) {
    if (!t.rollos.length) continue;
    let suma = 0;
    let todosConMetros = true;
    for (const r of t.rollos) {
      if (r.tipo === 'R') {
        const x = await prisma.recepcionRollo.findUnique({
          where: { id: r.id },
          select: { metraje: true, devuelto: true, detalle: { select: { resultado: true } }, salidas: SALIDAS_PARA_SALDO },
        });
        if (!x) errores.push(`Tela ${i + 1}: el rollo ${idRollo(r.id)} no existe`);
        else if (x.devuelto || x.detalle.resultado === 'DEVUELTA') errores.push(`Tela ${i + 1}: el rollo ${idRollo(r.id)} se devolvió al proveedor`);
        else suma += metrosParaOrden(x.metraje, x.salidas, ordenId);
      } else {
        const x = await prisma.rolloSinOc.findUnique({ where: { id: r.id }, select: { metraje: true, salidas: SALIDAS_PARA_SALDO } });
        const m = x ? metrosParaOrden(x.metraje, x.salidas, ordenId) : null;
        if (!x) errores.push(`Tela ${i + 1}: el rollo ${idRolloSinOc(r.id)} no existe`);
        else if (m === null) todosConMetros = false;
        else suma += m;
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
  const telasMal = await revisarTelas(datos);
  if (telasMal) return { ok: false, errores: telasMal };
  // La OP la asigna el sistema: el siguiente número de la secuencia (11955, 11956…).
  // Si por alguna razón ese número ya estaba usado con esa referencia, se toma el siguiente.
  for (let intento = 0; intento < 5; intento++) {
    const [{ n }] = await prisma.$queryRaw`SELECT nextval('ordenes_corte_op_seq')::text AS n`;
    try {
      const orden = await prisma.ordenCorte.create({
        data: { ...encabezado(datos), op: n, creadoPorId: usuarioId, ...datosHijos(datos) },
      });
      return { ok: true, id: orden.id, op: n };
    } catch (e) {
      if (!esIdRepetido(e)) throw e;
    }
  }
  return { ok: false, errores: { op: 'No se pudo asignar la OP. Intenta guardar otra vez.' } };
}

/** Actualiza la orden: el encabezado y reemplaza todas sus filas (colores, trazos y tendido). */
export async function actualizarOrdenCorte(id, datos) {
  if (!(await cortadoresValidos(datos.cortadorIds))) return { ok: false, errores: { cortadorIds: 'Algún cortador no existe' } };
  const malos = await revisarRollos(datos.tendidos, id);
  if (malos.length) return { ok: false, errores: Object.fromEntries(malos.map((m, k) => [`rollo${k}`, m])) };
  const existe = await prisma.ordenCorte.findUnique({ where: { id }, select: { id: true, referencia: true, op: true } });
  if (!existe) return { ok: false, errores: { general: 'La orden de corte no existe' } };
  if (!(await referenciaValida(datos.referencia, existe.referencia)))
    return { ok: false, errores: { referencia: 'Esa referencia no es una tela del catálogo' } };
  const telasMal = await revisarTelas(datos);
  if (telasMal) return { ok: false, errores: telasMal };
  // La OP no cambia al editar (la asignó el sistema); el ID único es OP + referencia.
  const repetido = await idRepetido(existe.op, datos.referencia, id);
  if (repetido) return { ok: false, errores: repetido };
  try {
    await guardarCambios(id, datos);
  } catch (e) {
    if (esIdRepetido(e)) return { ok: false, errores: mensajeIdRepetido({ op: existe.op, referencia: datos.referencia }) };
    throw e;
  }
  return { ok: true, id };
}

function guardarCambios(id, datos) {
  return prisma.$transaction([
    prisma.ordenCorteCortador.deleteMany({ where: { ordenCorteId: id } }),
    prisma.ordenCorteColor.deleteMany({ where: { ordenCorteId: id } }),
    prisma.ordenCorteTrazo.deleteMany({ where: { ordenCorteId: id } }),
    prisma.ordenCorteTendido.deleteMany({ where: { ordenCorteId: id } }),
    prisma.ordenCorte.update({ where: { id }, data: { ...encabezado(datos), ...datosHijos(datos) } }),
  ]);
}

/** Inicia el temporizador del corte (si ya estaba corriendo, no hace nada). */
export async function iniciarTemporizador(id) {
  await prisma.ordenCorte.updateMany({ where: { id, cronometroDesde: null }, data: { cronometroDesde: new Date() } });
}

/** Para el temporizador: suma al tiempo acumulado lo que corrió desde que se inició. */
export async function pararTemporizador(id) {
  return prisma.$transaction(async (tx) => {
    const o = await tx.ordenCorte.findUnique({ where: { id }, select: { cronometroDesde: true } });
    if (!o?.cronometroDesde) return;
    const segundos = Math.max(0, Math.floor((Date.now() - o.cronometroDesde.getTime()) / 1000));
    // Solo si sigue corriendo desde el mismo momento (evita sumar dos veces si se presiona doble).
    await tx.ordenCorte.updateMany({
      where: { id, cronometroDesde: o.cronometroDesde },
      data: { cronometroDesde: null, tiempoSegundos: { increment: segundos } },
    });
  });
}

/** Pone el temporizador en cero (y lo detiene). */
export async function reiniciarTemporizador(id) {
  await prisma.ordenCorte.update({ where: { id }, data: { cronometroDesde: null, tiempoSegundos: 0 } });
}

export function eliminarOrdenCorte(id) {
  return prisma.ordenCorte.delete({ where: { id } });
}

/** Opciones para los filtros de búsqueda: referencias, colores y cortadores (también inactivos). */
export async function opcionesBusquedaCorte() {
  const [telas, usadas, cortadores] = await Promise.all([
    prisma.tela.findMany({ select: { referencia: true, color: true } }),
    prisma.ordenCorte.findMany({ distinct: ['referencia'], select: { referencia: true } }),
    prisma.cortador.findMany({ orderBy: [{ activo: 'desc' }, { nombre: 'asc' }], select: { id: true, nombre: true, activo: true } }),
  ]);
  const ordenar = (a, b) => a.localeCompare(b, 'es');
  return {
    referencias: [...new Set([...usadas.map((o) => o.referencia), ...telas.map((t) => t.referencia)])].sort(ordenar),
    colores: [...new Set(telas.map((t) => t.color).filter(Boolean))].sort(ordenar),
    cortadores,
  };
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
    // Con los metros que le quedan a cada rollo; los que ya se gastaron todos no se ofrecen.
    rollos: [...rollos.map((r) => rolloPedido(r)), ...sinOc.map((r) => rolloSinOc(r))].filter((r) => r.metros === null || r.metros > 0),
  };
}

