// Acceso a datos de órdenes de corte. Solo este archivo habla con las tablas "ordenes_corte*".
import { prisma } from '@/lib/prisma';
import { existenciasTelas } from '@/modules/inventario/service';
import { aFechaDB, deFechaDB, idRollo, idRolloSinOc } from '@/lib/formato';
import { resumenTendido, codigoOrdenCorte } from '@/lib/corte';
import { tallasDeHoja } from '@/lib/tallas';
import { SALIDAS_PARA_SALDO, metrosParaOrden } from '@/modules/salidas-rollo/saldo';
import { revisarSalidasOrden, guardarSalidasOrden, liberarSalidasOrden, rollosSinHoja, rollosFueraDeOrden, salidasDeOrden, ErrorSalidas } from '@/modules/salidas-rollo/service';
import { datosParaHoja } from '@/modules/ordenes-trabajo/service';
import { sinPrecios } from '@/lib/trabajo';
import { rollosUsados, resumenUso } from './reporte';

const numero = (v) => (v === null || v === undefined ? null : Number(v));

// Salidas a corte de cada rollo: de ahí salen los metros que le quedan, si está en corte en otra orden
// y lo que se anotó que se usó en esta.
const SALIDAS_ROLLO = {
  ...SALIDAS_PARA_SALDO,
  select: {
    ...SALIDAS_PARA_SALDO.select,
    id: true,
    metrosUsados: true,
    gastoTodo: true,
    ordenTrabajoId: true,
    ordenCorte: { select: { op: true, referencia: true } },
    ordenTrabajo: { select: { op: true } },
  },
};

/**
 * Estado del rollo frente a la orden `ordenId` según sus salidas:
 * - enCorte: código de otra orden en la que está en corte sin anotar lo usado (no se puede usar aquí);
 * - uso: lo que se anotó en esta orden ({ abierto } si sigue en corte, o usados / gastoTodo / quedan);
 * - bloqueado: código de la orden en la que se usó después (lo de esta orden ya no se puede cambiar).
 * Con `ordenTrabajoId` (hoja de una orden de trabajo), lo que salió en su Extendido cuenta como de esta orden.
 */
function estadoEnOrden(salidas, ordenId, ordenTrabajoId = null) {
  const lista = salidas ?? [];
  const ultima = lista[lista.length - 1] ?? null;
  const esPropia = (s) => Boolean((ordenId && s.ordenCorteId === ordenId) || (ordenTrabajoId && s.ordenTrabajoId === ordenTrabajoId));
  const propia = lista.findLast(esPropia) ?? null;
  const codigo = (s) =>
    s.ordenCorte ? codigoOrdenCorte(s.ordenCorte.op, s.ordenCorte.referencia) : `OP ${s.ordenTrabajo?.op ?? '?'} (Extendido)`;
  return {
    enCorte: ultima && !ultima.cerradoEn && !esPropia(ultima) ? codigo(ultima) : null,
    uso: propia
      ? {
          abierto: !propia.cerradoEn,
          usados: numero(propia.metrosUsados),
          gastoTodo: propia.gastoTodo,
          quedan: numero(propia.metrosQuedan),
        }
      : null,
    bloqueado: propia && propia !== ultima ? codigo(ultima) : null,
  };
}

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
          id: true, // línea del pedido: su QR ("NB-PED:<id>") sirve para buscar sus rollos
          tela: { select: { referencia: true, color: true } },
          orden: { select: { numero: true, estado: true, proveedor: { select: { nombre: true } } } },
        },
      },
    },
  },
  // Órdenes de corte en las que ya se usó (rollo -> fila del tendido -> orden).
  tendidosCorte: { select: { tendido: { select: { orden: { select: { id: true, op: true } } } } } },
  // Salidas a corte: metros que le quedan y lo que se usó en cada orden.
  salidas: SALIDAS_ROLLO,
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
  // Salidas a corte: metros que le quedan y lo que se usó en cada orden.
  salidas: SALIDAS_ROLLO,
};

/**
 * Rollo de pedido -> { tipo, id, codigo, tela, color, metros, llegoCon, pedido, proveedor, numero, total, usadoEn }
 * metros: lo que cuenta en el tendido de la orden `ordenId` (si salió para ella, con lo que salió;
 * si no, lo que le queda). llegoCon: los metros con que llegó.
 */
const rolloPedido = (r, ordenId = null, ordenTrabajoId = null) => ({
  tipo: 'R',
  id: r.id,
  codigo: idRollo(r.id),
  tela: r.detalle.ordenDetalle.tela.referencia,
  color: r.detalle.ordenDetalle.tela.color ?? '',
  metros: metrosParaOrden(r.metraje, r.salidas, ordenId),
  llegoCon: Number(r.metraje),
  pedido: r.detalle.ordenDetalle.orden.numero,
  ordenDetalleId: r.detalle.ordenDetalle.id,
  proveedor: r.detalle.ordenDetalle.orden.proveedor.nombre,
  numero: r.numero,
  total: r.detalle._count.rollos,
  llegada: r.detalle.recepcion ? deFechaDB(r.detalle.recepcion.fechaLlegada) : null,
  registradoEn: r.registro?.escaneadoEn?.toISOString() ?? null,
  usadoEn: r.tendidosCorte.map((t) => t.tendido.orden),
  ...estadoEnOrden(r.salidas, ordenId, ordenTrabajoId),
});
const rolloSinOc = (r, ordenId = null, ordenTrabajoId = null) => ({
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
  ...estadoEnOrden(r.salidas, ordenId, ordenTrabajoId),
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
    .map((c) => ({ tela: c.tela ?? '', color: c.color, rollo: c.rollo ?? '', tallas: c.tallas ?? {}, observacion: c.observacion ?? '' }));
  const tendidos = o.tendidos
    .sort((a, b) => a.posicion - b.posicion)
    .map((t) => ({
      tela: t.tela,
      color: t.color ?? '',
      metros: numero(t.metros),
      capas: Array.from({ length: numTrazos }, (_, i) => (Array.isArray(t.capas) ? t.capas[i] ?? null : null)),
      retazo: numero(t.retazo),
      sesgo: numero(t.sesgo),
      // Escritos a mano (null = los calcula la app).
      extendidosReal: numero(t.extendidosReal),
      diferenciaReal: numero(t.diferenciaReal),
      // Rollos del inventario de esta tela (sus metros se suman): los que tenía para esta orden.
      rollos: (t.rollos ?? [])
        .sort((a, b) => a.posicion - b.posicion)
        .map((x) =>
          x.recepcionRollo
            ? rolloPedido(x.recepcionRollo, o.id, o.ordenTrabajoId)
            : rolloSinOc(x.rolloSinOc, o.id, o.ordenTrabajoId),
        ),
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
    // Orden de trabajo que esta hoja cierra (si es la hoja de cierre de una).
    ordenTrabajo: o.ordenTrabajo ? { ...o.ordenTrabajo, telas: sinPrecios(o.ordenTrabajo).telas } : null,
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
  ordenTrabajo: { select: { id: true, op: true, referencia: true, estado: true, tallas: true, telas: true } },
};

/**
 * Guarda en la ficha técnica de la orden de trabajo lo que escribió el encargado de cortes en la hoja de
 * corte de cada talla: la proporción real y el total de prendas (vacíos = salió lo que decía la ficha).
 * Las tallas que no estaban en la ficha se agregan al final.
 */
async function guardarTallasReal(db, ordenTrabajoId, tallasReal = {}, tallasTotal = {}) {
  // Se aparta la fila: el agente de fichas o alguien en la página puede estar cambiando las tallas ahora mismo.
  await db.$queryRaw`SELECT id FROM ordenes_trabajo WHERE id = ${ordenTrabajoId} FOR UPDATE`;
  const ot = await db.ordenTrabajo.findUnique({ where: { id: ordenTrabajoId }, select: { tallas: true } });
  if (!ot) return;
  const tallas = Array.isArray(ot.tallas) ? ot.tallas.map((t) => ({ ...t })) : [];
  const clave = (t) => String(t ?? '').trim().toUpperCase();
  for (const talla of new Set([...Object.keys(tallasReal), ...Object.keys(tallasTotal)])) {
    const real = tallasReal[talla] ?? '';
    const totalReal = tallasTotal[talla] ?? null;
    let fila = tallas.find((t) => clave(t.talla) === clave(talla));
    if (!fila) {
      if (!real && totalReal === null) continue;
      fila = { talla: clave(talla), proporcion: '' };
      tallas.push(fila);
    }
    fila.real = real;
    if (totalReal === null) delete fila.totalReal;
    else fila.totalReal = totalReal;
  }
  await db.ordenTrabajo.update({ where: { id: ordenTrabajoId }, data: { tallas } });
}

/** Lista de órdenes de corte (más recientes primero), con sus totales. */
/**
 * Lista y búsqueda de órdenes de corte (más recientes primero). Filtros (todos opcionales y se combinan):
 * - busqueda: texto libre (ID "11954-LICRA", OP, referencia, tela, color o descripción)
 * - codigo: ID u OP (ej. "11954-LICRA" o "11954")
 * - referencia: referencia de la tela, exacta (ej. LICRA)
 * - color: color de la orden, de sus prendas o de sus telas del tendido (contiene)
 * - desde / hasta: fecha de la orden de corte (AAAA-MM-DD)
 * - cortadorId: órdenes en las que trabajó ese cortador
 * - pendientes: solo las que tienen rollos en corte sin anotar cuánto se usó
 */
export async function listarOrdenesCorte({
  busqueda = '',
  codigo = '',
  referencia = '',
  color = '',
  desde = '',
  hasta = '',
  cortadorId = null,
  pendientes = false,
} = {}) {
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
  if (pendientes) filtros.push({ salidasRollo: { some: { cerradoEn: null } } });

  const ordenes = await prisma.ordenCorte.findMany({
    where: filtros.length ? { AND: filtros } : undefined,
    orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
    take: 300,
    // Con cuántos rollos siguen en corte sin anotar lo que se usó.
    include: { ...INCLUIR, _count: { select: { salidasRollo: { where: { cerradoEn: null } } } } },
  });
  return ordenes.map((o) => {
    const p = aPlano(o);
    return {
      ...p,
      prendas: tallasDeHoja(p.ordenTrabajo?.tallas ?? null, p.colores).total ?? 0,
      resumen: resumenTendido(p.tendidos, p.trazos),
      porAnotar: o._count.salidasRollo,
    };
  });
}

/**
 * Precio y fecha de entrada de los rollos de cada fila del tendido (en el orden de la hoja): el precio
 * por metro del pedido (OC) y la fecha de llegada de su verificación. Los rollos sin OC no traen.
 * Solo para el administrador (la ficha técnica los muestra donde Diseño no los escribió).
 */
export async function entradasDeHoja(ordenCorteId) {
  const tendidos = await prisma.ordenCorteTendido.findMany({
    where: { ordenCorteId },
    orderBy: { posicion: 'asc' },
    select: {
      rollos: {
        orderBy: { posicion: 'asc' },
        select: {
          recepcionRollo: {
            select: {
              detalle: { select: { recepcion: { select: { fechaLlegada: true } }, ordenDetalle: { select: { precioUnitario: true } } } },
            },
          },
        },
      },
    },
  });
  return tendidos.map((t) =>
    t.rollos
      .filter((r) => r.recepcionRollo)
      .map((r) => ({
        precio: numero(r.recepcionRollo.detalle.ordenDetalle.precioUnitario),
        fecha: deFechaDB(r.recepcionRollo.detalle.recepcion.fechaLlegada),
      })),
  );
}

export async function obtenerOrdenCorte(id) {
  const o = await prisma.ordenCorte.findUnique({ where: { id }, include: INCLUIR });
  return o ? aPlano(o) : null;
}

export const HOJA_CERRADA = 'Esta hoja de corte ya se guardó llena y no se puede cambiar.';

/**
 * ¿La hoja ya quedó llena? Desde ahí nadie la cambia ni la elimina. Está llena cuando su orden de trabajo se
 * finalizó, o cuando la tela ya se extendió y se cortó (solo puede faltar Tiqueteo) y la hoja tiene el tendido,
 * las prendas y lo usado de todos sus rollos. Mientras falte algo de eso, sigue en proceso y se puede editar.
 */
export async function hojaCerrada(orden) {
  if (!orden) return false;
  const otId = orden.ordenTrabajo?.id ?? null;
  if (orden.ordenTrabajo?.estado === 'FINALIZADA') return true;
  // Hojas viejas con el cronómetro corriendo: todavía se están cortando.
  if (orden.cronometroDesde) return false;
  if (!orden.tendidos.length || !(tallasDeHoja(orden.ordenTrabajo?.tallas ?? null, orden.colores).total > 0)) return false;
  const [salidas, sinHoja, sinTerminar] = await Promise.all([
    salidasDeOrden(orden.id),
    otId ? rollosSinHoja(otId) : [],
    otId ? prisma.subprocesoOrden.count({ where: { ordenTrabajoId: otId, tipo: { not: 'TIQUETEO' }, terminadoEn: null } }) : 0,
  ]);
  return !sinHoja.length && !sinTerminar && resumenUso(rollosUsados(orden, salidas), salidas).porAnotar === 0;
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
        rollo: c.rollo || null,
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
        sesgo: t.sesgo ?? null,
        extendidosReal: t.extendidosReal,
        diferenciaReal: t.diferenciaReal,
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
      errores[`color-${i}`] = c.color
        ? `Color ${i + 1}: ${c.tela} no tiene el color ${c.color} en el catálogo`
        : `Color ${i + 1}: escoge el color de ${c.tela}`;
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

// Rollos del tendido con lo que se anotó que se usó de cada uno.
const rollosDe = (datos) => datos.tendidos.flatMap((t) => t.rollos);
// Guardar una orden con muchos rollos puede tomar varios segundos (la base está en la nube).
const OPCIONES_TX = { maxWait: 10_000, timeout: 60_000 };
const erroresRollos = (lista) => Object.fromEntries(lista.map((m, k) => [`rollo${k}`, m]));

/**
 * Hoja de cierre de una orden de trabajo: la orden debe estar en proceso, con el Trazo terminado y
 * sin hoja todavía. La OP es la de la orden de trabajo; el personal y el tiempo, los de sus subprocesos.
 */
async function datosDeOrdenTrabajo(ordenTrabajoId) {
  const ot = await datosParaHoja(ordenTrabajoId);
  if (!ot) return { error: 'La orden de trabajo no existe' };
  if (ot.estado !== 'EN_PROCESO') return { error: 'La orden de trabajo no está en proceso' };
  if (ot.hojaId) return { error: 'Esa orden de trabajo ya tiene su hoja de corte' };
  if (!ot.trazoTerminado) return { error: 'Primero debe terminar el Trazo de la orden de trabajo' };
  return { ot };
}

export async function crearOrdenCorte(usuarioId, datos) {
  // Una hoja de corte nueva siempre es la de cierre de una orden de trabajo.
  if (!datos.ordenTrabajoId) {
    return { ok: false, errores: { ordenTrabajo: 'La hoja de corte se llena desde su orden de trabajo, al final de Tiqueteo' } };
  }
  let ot = null;
  if (datos.ordenTrabajoId) {
    const r = await datosDeOrdenTrabajo(datos.ordenTrabajoId);
    if (r.error) return { ok: false, errores: { ordenTrabajo: r.error } };
    ot = r.ot;
    datos = { ...datos, cortadorIds: ot.cortadorIds, tiempoSegundos: ot.tiempoSegundos, cronometroDesde: null };
  }
  if (!(await referenciaValida(datos.referencia))) return { ok: false, errores: { referencia: 'Esa referencia no es una tela del catálogo' } };
  if (!(await cortadoresValidos(datos.cortadorIds))) return { ok: false, errores: { cortadorIds: 'Algún cortador no existe' } };
  const malos = await revisarRollos(datos.tendidos);
  if (malos.length) return { ok: false, errores: erroresRollos(malos) };
  const telasMal = await revisarTelas(datos);
  if (telasMal) return { ok: false, errores: telasMal };
  // Los rollos salen de bodega con la orden: se revisan antes de tomar la OP. En la hoja de una orden
  // de trabajo, los rollos escaneados en su Extendido ya salieron: quedan con la hoja (y si se quitaron
  // del tendido, vuelven a bodega).
  const rollos = rollosDe(datos);
  const previosOt = ot ? await rollosSinHoja(ot.id) : [];
  const usoMal = await revisarSalidasOrden({ rollos, previos: previosOt, ordenTrabajoId: ot?.id ?? null });
  if (usoMal.length) return { ok: false, errores: erroresRollos(usoMal) };
  // La tela de cada rollo debe ser la de la ficha (o venir autorizada desde Extendido).
  const fueraMal = ot ? await rollosFueraDeOrden(ot.id, rollos) : [];
  if (fueraMal.length) return { ok: false, errores: erroresRollos(fueraMal) };
  // Hoja de una orden de trabajo: lleva la OP de la orden de trabajo.
  if (ot) {
    const repetido = await idRepetido(ot.op, datos.referencia);
    if (repetido) return { ok: false, errores: repetido };
    try {
      const orden = await prisma.$transaction(async (tx) => {
        const o = await tx.ordenCorte.create({
          data: { ...encabezado(datos), op: ot.op, ordenTrabajoId: ot.id, creadoPorId: usuarioId, ...datosHijos(datos) },
        });
        await guardarSalidasOrden(tx, { ordenCorteId: o.id, usuarioId, rollos, previos: await rollosSinHoja(ot.id, tx), ordenTrabajoId: ot.id });
        await guardarTallasReal(tx, ot.id, datos.tallasReal, datos.tallasTotal);
        return o;
      }, OPCIONES_TX);
      return { ok: true, id: orden.id, op: ot.op, ordenTrabajoId: ot.id };
    } catch (e) {
      if (e instanceof ErrorSalidas) return { ok: false, errores: erroresRollos(e.errores) };
      if (esIdRepetido(e)) {
        const otra = await prisma.ordenCorte.findUnique({ where: { ordenTrabajoId: ot.id }, select: { id: true } });
        return { ok: false, errores: otra ? { ordenTrabajo: 'Esa orden de trabajo ya tiene su hoja de corte' } : mensajeIdRepetido({ op: ot.op, referencia: datos.referencia }) };
      }
      throw e;
    }
  }
  // La OP la asigna el sistema: el siguiente número de la secuencia (11955, 11956…).
  // Si por alguna razón ese número ya estaba usado con esa referencia, se toma el siguiente.
  for (let intento = 0; intento < 5; intento++) {
    const [{ n }] = await prisma.$queryRaw`SELECT nextval('ordenes_corte_op_seq')::text AS n`;
    try {
      const orden = await prisma.$transaction(async (tx) => {
        const o = await tx.ordenCorte.create({
          data: { ...encabezado(datos), op: n, creadoPorId: usuarioId, ...datosHijos(datos) },
        });
        await guardarSalidasOrden(tx, { ordenCorteId: o.id, usuarioId, rollos });
        return o;
      }, OPCIONES_TX);
      return { ok: true, id: orden.id, op: n };
    } catch (e) {
      if (e instanceof ErrorSalidas) return { ok: false, errores: erroresRollos(e.errores) };
      if (!esIdRepetido(e)) throw e;
    }
  }
  return { ok: false, errores: { op: 'No se pudo asignar la OP. Intenta guardar otra vez.' } };
}

/**
 * Actualiza la orden: el encabezado, reemplaza todas sus filas (colores, trazos y tendido) y guarda
 * lo que se usó de cada rollo (los rollos nuevos salen de bodega; los que se quitan vuelven).
 */
export async function actualizarOrdenCorte(id, datos, usuarioId) {
  if (await hojaCerrada(await obtenerOrdenCorte(id))) return { ok: false, errores: { cerrada: HOJA_CERRADA } };
  // La hoja de una orden de trabajo sigue tomando el personal y el tiempo de sus subprocesos.
  const unida = await prisma.ordenCorte.findUnique({ where: { id }, select: { ordenTrabajoId: true } });
  if ((unida?.ordenTrabajoId ?? null) !== (datos.ordenTrabajoId ?? null)) {
    return { ok: false, errores: { ordenTrabajo: 'La orden de trabajo de esta hoja no coincide. Recarga la página.' } };
  }
  if (unida?.ordenTrabajoId) {
    const ot = await datosParaHoja(unida.ordenTrabajoId);
    datos = { ...datos, cortadorIds: ot.cortadorIds, tiempoSegundos: ot.tiempoSegundos, cronometroDesde: null };
  }
  if (!(await cortadoresValidos(datos.cortadorIds))) return { ok: false, errores: { cortadorIds: 'Algún cortador no existe' } };
  const malos = await revisarRollos(datos.tendidos, id);
  if (malos.length) return { ok: false, errores: erroresRollos(malos) };
  const existe = await prisma.ordenCorte.findUnique({
    where: { id },
    select: {
      id: true,
      referencia: true,
      op: true,
      tendidos: { select: { rollos: { select: { recepcionRolloId: true, rolloSinOcId: true } } } },
    },
  });
  if (!existe) return { ok: false, errores: { general: 'La orden de corte no existe' } };
  if (!(await referenciaValida(datos.referencia, existe.referencia)))
    return { ok: false, errores: { referencia: 'Esa referencia no es una tela del catálogo' } };
  const telasMal = await revisarTelas(datos);
  if (telasMal) return { ok: false, errores: telasMal };
  // La OP no cambia al editar (la asignó el sistema); el ID único es OP + referencia.
  const repetido = await idRepetido(existe.op, datos.referencia, id);
  if (repetido) return { ok: false, errores: repetido };
  // Rollos que la orden ya tenía en el tendido (si se quitan, vuelven a bodega como estaban).
  // En la hoja de una orden de trabajo también cuentan los rollos escaneados en Extendido después de hacer la hoja.
  const ordenTrabajoId = unida?.ordenTrabajoId ?? null;
  const previos = [
    ...existe.tendidos.flatMap((t) =>
      t.rollos.map((x) => (x.recepcionRolloId ? { tipo: 'R', id: x.recepcionRolloId } : { tipo: 'SOC', id: x.rolloSinOcId })),
    ),
    ...(ordenTrabajoId ? await rollosSinHoja(ordenTrabajoId) : []),
  ];
  const rollos = rollosDe(datos);
  const usoMal = await revisarSalidasOrden({ ordenCorteId: id, rollos, previos, ordenTrabajoId });
  if (usoMal.length) return { ok: false, errores: erroresRollos(usoMal) };
  const fueraMal = ordenTrabajoId ? await rollosFueraDeOrden(ordenTrabajoId, rollos) : [];
  if (fueraMal.length) return { ok: false, errores: erroresRollos(fueraMal) };
  try {
    await prisma.$transaction(async (tx) => {
      await tx.ordenCorteCortador.deleteMany({ where: { ordenCorteId: id } });
      await tx.ordenCorteColor.deleteMany({ where: { ordenCorteId: id } });
      await tx.ordenCorteTrazo.deleteMany({ where: { ordenCorteId: id } });
      await tx.ordenCorteTendido.deleteMany({ where: { ordenCorteId: id } });
      await tx.ordenCorte.update({ where: { id }, data: { ...encabezado(datos), ...datosHijos(datos) } });
      await guardarSalidasOrden(tx, { ordenCorteId: id, usuarioId, rollos, previos, ordenTrabajoId });
      if (ordenTrabajoId) await guardarTallasReal(tx, ordenTrabajoId, datos.tallasReal, datos.tallasTotal);
    }, OPCIONES_TX);
  } catch (e) {
    if (e instanceof ErrorSalidas) return { ok: false, errores: erroresRollos(e.errores) };
    if (esIdRepetido(e)) return { ok: false, errores: mensajeIdRepetido({ op: existe.op, referencia: datos.referencia }) };
    throw e;
  }
  return { ok: true, id };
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

/**
 * Elimina la orden de corte. Sus rollos vuelven a bodega como estaban antes de la orden, salvo que
 * alguno se haya usado después en otra orden: entonces no se elimina. -> { ok, errores? }
 */
export async function eliminarOrdenCorte(id) {
  if (await hojaCerrada(await obtenerOrdenCorte(id))) return { ok: false, errores: [HOJA_CERRADA] };
  return prisma.$transaction(async (tx) => {
    const errores = await liberarSalidasOrden(tx, id);
    if (errores.length) return { ok: false, errores };
    await tx.ordenCorte.delete({ where: { id } });
    return { ok: true };
  }, OPCIONES_TX);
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
 * rollos del inventario (de pedidos recibidos y sin OC) para el tendido por rollo. Con
 * `ordenTrabajoId` (hoja de una orden de trabajo), los rollos escaneados en su Extendido no salen
 * como "en corte en otra orden".
 */
export async function opcionesOrdenCorte({ ordenTrabajoId = null } = {}) {
  const [cortadores, telas, rollos, sinOc, existencias] = await Promise.all([
    prisma.cortador.findMany({ where: { activo: true }, orderBy: { nombre: 'asc' }, select: { id: true, nombre: true, cargo: true } }),
    prisma.tela.findMany({ where: { activa: true }, orderBy: [{ referencia: 'asc' }, { color: 'asc' }], select: { id: true, referencia: true, color: true } }),
    // Rollos que entraron al inventario: no devueltos, de telas aceptadas en pedidos recibidos.
    prisma.recepcionRollo.findMany({
      where: {
        devuelto: false,
        detalle: {
          resultado: 'ACEPTADA',
          ordenDetalle: { orden: { estado: { in: ['RECIBIDA', 'RECIBIDA_PARCIAL', 'POR_VERIFICAR'] } } },
        },
      },
      // Todos los rollos ingresados (sin límite), para que el escáner de la orden reconozca cualquiera.
      orderBy: { id: 'desc' },
      select: SELECT_ROLLO,
    }),
    prisma.rolloSinOc.findMany({ orderBy: { id: 'desc' }, select: SELECT_SIN_OC }),
    existenciasTelas(),
  ]);
  const enBodega = new Map(existencias.map((e) => [e.id, e]));
  return {
    cortadores,
    telas: [...new Set(telas.map((t) => t.referencia))],
    // Cada tela del catálogo (referencia + color): en el tendido solo se escogen las de la referencia de la orden.
    // El id sirve para el QR de la tela en su color ("NB-COLOR:<id>").
    // Con lo que hay en bodega de cada una, para avisar "No hay stock en bodega" al escogerla.
    catalogo: telas.map((t) => ({
      id: t.id,
      referencia: t.referencia,
      color: t.color ?? '',
      metros: enBodega.get(t.id)?.metros ?? 0,
      rollos: enBodega.get(t.id)?.rollos ?? 0,
    })),
    colores: [...new Set(telas.map((t) => t.color).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    // Todos, con los metros que le quedan a cada rollo. Los gastados (0 m) van para avisar al
    // escanearlos, pero no se ofrecen; los que están en corte en otra orden van marcados con enCorte.
    rollos: [...rollos.map((r) => rolloPedido(r, null, ordenTrabajoId)), ...sinOc.map((r) => rolloSinOc(r, null, ordenTrabajoId))],
  };
}

