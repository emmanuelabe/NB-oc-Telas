// Acceso a datos de las órdenes de trabajo de Corte. Solo este archivo habla con las tablas
// "ordenes_trabajo", "subprocesos_orden", "tramos_trabajo", "correcciones_tramo" y "cambios_ficha".
import { createHash } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { aFechaDB, deFechaDB } from '@/lib/formato';
import { TALLAS_CORTE, codigoOrdenCorte, leerCodigoRollo } from '@/lib/corte';
import { tallasDeHoja } from '@/lib/tallas';
import { claveTalla, diferenciasFicha } from '@/lib/cambios-ficha';
import { salidasDeTrabajo, sacarRolloParaTrabajo, devolverRolloDeTrabajo, rollosSinHoja } from '@/modules/salidas-rollo/service';
import { TALLAS_IMPRESION } from '@/lib/ficha';
import { limiteTramo, pasoLaSalida, textoSalida } from '@/lib/jornada';
import {
  SUBPROCESOS_FIJOS,
  SUBPROCESOS_OPCIONALES,
  NOMBRE_SUBPROCESO,
  CAMPOS_PRECIO,
  subprocesosDe,
  puedeTrabajar,
  trazoTerminado,
  resumenTiempos,
  tiemposDeLaOrden,
} from '@/lib/trabajo';

const CORTADOR = { select: { id: true, nombre: true, cargo: true } };
const INCLUIR = {
  subprocesos: {
    orderBy: { id: 'asc' },
    include: {
      tramos: {
        orderBy: [{ inicio: 'asc' }, { id: 'asc' }],
        include: {
          cortador: CORTADOR,
          correcciones: { orderBy: { creadoEn: 'asc' }, include: { usuario: { select: { nombre: true } } } },
        },
      },
    },
  },
  ordenCorte: { select: { id: true, op: true, referencia: true, _count: { select: { salidasRollo: { where: { cerradoEn: null } } } } } },
  creadoPor: { select: { nombre: true } },
  iniciadaPor: { select: { nombre: true } },
  finalizadaPor: { select: { nombre: true } },
};

const iso = (d) => (d ? d.toISOString() : null);

/** Orden de la base de datos -> datos para las pantallas (fechas como texto ISO). */
function aPlano(o) {
  const subprocesos = subprocesosDe(o.subprocesos).map((tipo) => {
    const s = o.subprocesos.find((x) => x.tipo === tipo);
    return {
      id: s?.id ?? null,
      tipo,
      iniciadoEn: iso(s?.iniciadoEn),
      terminadoEn: iso(s?.terminadoEn),
      nota: s?.nota ?? '',
      tramos: (s?.tramos ?? []).map((t) => ({
        id: t.id,
        inicio: iso(t.inicio),
        fin: iso(t.fin),
        cierre: t.cierre,
        cortador: t.cortador,
        correcciones: (t.correcciones ?? []).map((c) => ({
          id: c.id,
          inicioAntes: iso(c.inicioAntes),
          finAntes: iso(c.finAntes),
          inicioNuevo: iso(c.inicioNuevo),
          finNuevo: iso(c.finNuevo),
          motivo: c.motivo,
          usuario: c.usuario?.nombre ?? '',
          creadoEn: iso(c.creadoEn),
        })),
      })),
    };
  });
  return {
    id: o.id,
    op: o.op,
    referencia: o.referencia,
    fecha: o.fecha ? deFechaDB(o.fecha) : null,
    molde: o.molde ?? '',
    plu: o.plu ?? '',
    descripcion: o.descripcion ?? '',
    lavado: o.lavado ?? '',
    hilos: o.hilos ?? '',
    procesos: o.procesos ?? '',
    marquilla: o.marquilla ?? '',
    especificaciones: o.especificaciones ?? '',
    insumos: Array.isArray(o.insumos) ? o.insumos : [],
    tallas: Array.isArray(o.tallas) ? o.tallas : [],
    telas: Array.isArray(o.telas) ? o.telas : [],
    precios: Array.isArray(o.precios) ? o.precios : [],
    imagenes: Array.isArray(o.imagenes) ? o.imagenes : [],
    origen: o.origen,
    archivo: o.archivo ?? null,
    archivoModificado: iso(o.archivoModificado),
    advertencias: Array.isArray(o.advertencias) ? o.advertencias : [],
    cambioDisenoEn: iso(o.cambioDisenoEn),
    estado: o.estado,
    iniciadaEn: iso(o.iniciadaEn),
    iniciadaPor: o.iniciadaPor?.nombre ?? null,
    finalizadaEn: iso(o.finalizadaEn),
    finalizadaPor: o.finalizadaPor?.nombre ?? null,
    creadoEn: iso(o.creadoEn),
    creadoPor: o.creadoPor?.nombre ?? null,
    ordenCorte: o.ordenCorte
      ? { id: o.ordenCorte.id, codigo: codigoOrdenCorte(o.ordenCorte.op, o.ordenCorte.referencia), porAnotar: o.ordenCorte._count.salidasRollo }
      : null,
    subprocesos,
  };
}

/**
 * Pausa sola, a la hora de salida, los tramos que siguen corriendo de un día anterior (o pasada la
 * salida): así no cuenta la noche si a alguien se le olvidó pausar. Se llama antes de leer o cambiar
 * tiempos, así que no hace falta una tarea programada.
 */
export async function cerrarTramosVencidos(ahora = new Date()) {
  const abiertos = await prisma.tramoTrabajo.findMany({ where: { fin: null }, select: { id: true, inicio: true } });
  for (const t of abiertos) {
    const limite = limiteTramo(t.inicio);
    if (ahora > limite) {
      // Solo si sigue abierto (otro equipo pudo cerrarlo al mismo tiempo).
      await prisma.tramoTrabajo.updateMany({ where: { id: t.id, fin: null }, data: { fin: limite, cierre: 'JORNADA' } });
    }
  }
}

/** Filtro de búsqueda por OP o referencia (exacta primero; también "contiene"). */
function filtroBusqueda(q) {
  const t = String(q ?? '').trim();
  if (!t) return null;
  const contiene = { contains: t, mode: 'insensitive' };
  return { OR: [{ op: contiene }, { referencia: contiene }, { descripcion: contiene }] };
}

/**
 * Tablero de la sala de corte: pendientes (las que entraron de último, arriba), en proceso y las últimas
 * finalizadas. Con `busqueda` (OP o referencia) filtra las tres listas.
 */
export async function tableroTrabajo({ busqueda = '' } = {}) {
  await cerrarTramosVencidos();
  const filtro = filtroBusqueda(busqueda);
  const donde = (estado) => (filtro ? { AND: [{ estado }, filtro] } : { estado });
  const [pendientes, enProceso, finalizadas, historicas] = await Promise.all([
    prisma.ordenTrabajo.findMany({ where: donde('PENDIENTE'), orderBy: [{ creadoEn: 'desc' }, { id: 'desc' }], take: 200, include: INCLUIR }),
    prisma.ordenTrabajo.findMany({ where: donde('EN_PROCESO'), orderBy: [{ iniciadaEn: 'asc' }], take: 200, include: INCLUIR }),
    prisma.ordenTrabajo.findMany({ where: donde('FINALIZADA'), orderBy: [{ finalizadaEn: 'desc' }], take: filtro ? 100 : 15, include: INCLUIR }),
    // Las OP viejas de la carpeta de Diseño solo salen al buscar.
    filtro
      ? prisma.ordenTrabajo.findMany({ where: donde('HISTORICA'), orderBy: [{ fecha: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }], take: 50, include: INCLUIR })
      : [],
  ]);
  return { pendientes: pendientes.map(aPlano), enProceso: enProceso.map(aPlano), finalizadas: finalizadas.map(aPlano), historicas: historicas.map(aPlano) };
}

/**
 * En qué está trabajando ahora cada persona (su tramo abierto; una sola tarea a la vez):
 * { [cortadorId]: [{ ordenId, op, referencia, tipo }] }. Sirve para mostrar quién está ocupado y dónde.
 */
export async function ocupacionPersonal() {
  const abiertos = await prisma.tramoTrabajo.findMany({
    where: { fin: null },
    orderBy: { inicio: 'asc' },
    select: { cortadorId: true, subproceso: { select: { tipo: true, orden: { select: { id: true, op: true, referencia: true } } } } },
  });
  const porPersona = {};
  for (const t of abiertos) {
    (porPersona[t.cortadorId] ??= []).push({
      ordenId: t.subproceso.orden.id,
      op: t.subproceso.orden.op,
      referencia: t.subproceso.orden.referencia,
      tipo: t.subproceso.tipo,
    });
  }
  return porPersona;
}

/**
 * Contadores que están corriendo ahora en toda la sala (para el aviso de todas las pantallas):
 * [{ ordenId, op, referencia, tipo, personas: ['Ana', …], desde }], de la que lleva más tiempo a la última.
 */
export async function contadoresActivos() {
  await cerrarTramosVencidos();
  const abiertos = await prisma.tramoTrabajo.findMany({
    where: { fin: null },
    orderBy: { inicio: 'asc' },
    select: {
      inicio: true,
      cortador: { select: { nombre: true } },
      subproceso: { select: { id: true, tipo: true, orden: { select: { id: true, op: true, referencia: true } } } },
    },
  });
  const porSub = new Map();
  for (const t of abiertos) {
    const s = t.subproceso;
    if (!porSub.has(s.id)) {
      porSub.set(s.id, { ordenId: s.orden.id, op: s.orden.op, referencia: s.orden.referencia, tipo: s.tipo, personas: [], desde: iso(t.inicio) });
    }
    porSub.get(s.id).personas.push(t.cortador.nombre);
  }
  return [...porSub.values()];
}

/** Cuántas órdenes de trabajo están pendientes (para el aviso del menú). */
export function contarPendientesTrabajo() {
  return prisma.ordenTrabajo.count({ where: { estado: 'PENDIENTE' } });
}

/** Una orden de trabajo con todo: ficha, subprocesos con sus tiempos y los rollos que salieron para ella. */
export async function obtenerOrdenTrabajo(id) {
  await cerrarTramosVencidos();
  const o = await prisma.ordenTrabajo.findUnique({ where: { id }, include: INCLUIR });
  if (!o) return null;
  return { ...aPlano(o), rollos: await salidasDeTrabajo(id), huella: huellaFicha(o), version: o.actualizadoEn.toISOString() };
}

const CAMPOS_FICHA = ['op', 'referencia', 'fecha', 'molde', 'plu', 'descripcion', 'lavado', 'hilos', 'procesos', 'marquilla', 'especificaciones', 'insumos', 'tallas', 'telas', 'imagenes'];

/** Huella de lo que se edita en la ficha, para saber si cambió mientras alguien la tenía abierta. */
const huellaFicha = (o) => createHash('sha1').update(JSON.stringify(CAMPOS_FICHA.map((k) => o[k]))).digest('hex');

/** Última vez que cambió la orden (la pantalla abierta la consulta para ponerse al día sola). */
export async function versionOrdenTrabajo(id) {
  const o = await prisma.ordenTrabajo.findUnique({ where: { id }, select: { actualizadoEn: true } });
  return iso(o?.actualizadoEn);
}

/** Historial de la ficha, lo más nuevo primero. Los cambios de precios solo los ve el administrador. */
export async function cambiosDeFicha(ordenTrabajoId, { conPrecios = false } = {}) {
  const filas = await prisma.cambioFicha.findMany({
    where: { ordenTrabajoId },
    orderBy: [{ creadoEn: 'desc' }, { id: 'desc' }],
    take: 50,
    include: { usuario: { select: { nombre: true } } },
  });
  return filas
    .map((f) => ({
      id: f.id,
      origen: f.origen,
      usuario: f.usuario?.nombre ?? null,
      aplicado: f.aplicado,
      revisado: f.revisado,
      creadoEn: iso(f.creadoEn),
      cambios: f.cambios.filter((c) => conPrecios || !c.soloAdmin),
    }))
    .filter((f) => f.cambios.length);
}

/**
 * Rollo escaneado en Extendido (pistola, cámara o escrito): sale de bodega para esta orden y queda en
 * corte; los metros exactos se anotan al cerrar, en la hoja de corte.
 */
export async function escanearRolloExtendido(ordenId, texto, usuarioId, autorizacion = null) {
  const leido = leerCodigoRollo(texto);
  if (!leido) return { ok: false, error: `Código incorrecto: "${String(texto ?? '').trim()}" no es de un rollo. Escanea el QR o el código de barras del rollo (ej. R-00012). No se registró nada.` };
  const o = await prisma.ordenTrabajo.findUnique({
    where: { id: ordenId },
    select: { estado: true, subprocesos: { select: { tipo: true, iniciadoEn: true } } },
  });
  if (!o) return { ok: false, error: 'La orden de trabajo no existe' };
  if (o.estado !== 'EN_PROCESO') return { ok: false, error: 'La orden de trabajo no está en proceso' };
  if (!o.subprocesos.find((s) => s.tipo === 'EXTENDIDO')?.iniciadoEn) return { ok: false, error: 'Primero inicien Extendido' };
  return sacarRolloParaTrabajo({ ordenTrabajoId: ordenId, rollo: leido, usuarioId, autorizacion });
}

/** Quita un rollo escaneado por error en Extendido (vuelve a bodega), mientras la orden está en proceso. */
export async function quitarRolloExtendido(ordenId, salidaId) {
  const o = await prisma.ordenTrabajo.findUnique({ where: { id: ordenId }, select: { estado: true } });
  if (o?.estado !== 'EN_PROCESO') return { ok: false, error: 'La orden de trabajo no está en proceso' };
  return devolverRolloDeTrabajo({ ordenTrabajoId: ordenId, salidaId });
}

/**
 * Buscador de fichas técnicas / órdenes de trabajo por OP o referencia (también la descripción), con lo
 * que llenó Corte: unidades cortadas, tiempo total y su hoja de corte. Las anuladas no salen.
 * estado: '' (todas), PENDIENTE, EN_PROCESO, FINALIZADA o HISTORICA. Máximo 100 (las más recientes).
 */
export async function buscarFichas({ busqueda = '', estado = '' } = {}) {
  await cerrarTramosVencidos();
  const filtro = filtroBusqueda(busqueda);
  const where = {
    AND: [estado ? { estado } : { estado: { not: 'ANULADA' } }, ...(filtro ? [filtro] : [])],
  };
  const [total, lista] = await Promise.all([
    prisma.ordenTrabajo.count({ where }),
    prisma.ordenTrabajo.findMany({
      where,
      // Por la fecha de la ficha (las de Excel se cargaron todas el mismo día).
      orderBy: [{ fecha: { sort: 'desc', nulls: 'last' } }, { creadoEn: 'desc' }, { id: 'desc' }],
      take: 100,
      select: {
        id: true,
        op: true,
        referencia: true,
        fecha: true,
        descripcion: true,
        estado: true,
        finalizadaEn: true,
        telas: true,
        tallas: true,
        ordenCorte: { select: { id: true, op: true, referencia: true, colores: { select: { tela: true, tallas: true } } } },
        subprocesos: { select: { tipo: true, tramos: { select: { inicio: true, fin: true } } } },
      },
    }),
  ]);
  return {
    total,
    fichas: lista.map((o) => ({
      id: o.id,
      op: o.op,
      referencia: o.referencia,
      fecha: o.fecha ? deFechaDB(o.fecha) : null,
      descripcion: o.descripcion ?? '',
      estado: o.estado,
      finalizadaEn: iso(o.finalizadaEn),
      telas: (Array.isArray(o.telas) ? o.telas : []).map((t) => t.tela).filter(Boolean),
      hoja: o.ordenCorte ? { id: o.ordenCorte.id, codigo: codigoOrdenCorte(o.ordenCorte.op, o.ordenCorte.referencia) } : null,
      unidades: o.ordenCorte ? tallasDeHoja(o.tallas, o.ordenCorte.colores).total : null,
      segundos: resumenTiempos(o.subprocesos).suma,
    })),
  };
}

/** Busca por OP o referencia exacta (para abrir directo una orden). */
export async function buscarOrdenTrabajoExacta(texto) {
  const t = String(texto ?? '').trim();
  if (!t) return [];
  return prisma.ordenTrabajo.findMany({
    where: { OR: [{ op: { equals: t, mode: 'insensitive' } }, { referencia: { equals: t, mode: 'insensitive' } }] },
    select: { id: true },
    take: 2,
  });
}

const datosFicha = (d) => ({
  op: d.op,
  referencia: d.referencia,
  fecha: d.fecha ? aFechaDB(d.fecha) : null,
  molde: d.molde,
  plu: d.plu,
  descripcion: d.descripcion,
  lavado: d.lavado,
  hilos: d.hilos,
  procesos: d.procesos,
  marquilla: d.marquilla,
  especificaciones: d.especificaciones,
  insumos: d.insumos,
  tallas: d.tallas,
  telas: d.telas,
  imagenes: d.imagenes ?? [],
});

const normal = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase();

/**
 * Quien no es administrador no ve los precios de las telas: al guardar se le conservan los que
 * tenía cada tela (por su nombre o, si no, por su posición).
 */
function conservarPrecios(telas, anteriores) {
  return telas.map((t, i) => {
    const previa = anteriores.find((a) => normal(a.tela) === normal(t.tela)) ?? anteriores[i] ?? {};
    const limpia = Object.fromEntries(Object.entries(t).filter(([k]) => !CAMPOS_PRECIO.includes(k)));
    return { ...limpia, ...Object.fromEntries(CAMPOS_PRECIO.filter((k) => previa[k]).map((k) => [k, previa[k]])) };
  });
}

/** Imágenes guardadas de una orden (para saber cuáles se quitaron al editar). */
export async function imagenesDe(id) {
  const o = await prisma.ordenTrabajo.findUnique({ where: { id }, select: { imagenes: true } });
  return Array.isArray(o?.imagenes) ? o.imagenes : [];
}

const mensajeRepetida = (d) => ({ op: `Ya existe una orden de trabajo con la OP ${d.op} y la referencia ${d.referencia}` });

export async function crearOrdenTrabajo(usuarioId, datos) {
  const otra = await prisma.ordenTrabajo.findUnique({ where: { op_referencia: { op: datos.op, referencia: datos.referencia } }, select: { id: true, estado: true } });
  // Si había una anulada con la misma OP y referencia, vuelve a quedar pendiente con estos datos.
  if (otra?.estado === 'ANULADA') {
    await prisma.ordenTrabajo.update({
      where: { id: otra.id },
      data: { ...datosFicha(datos), estado: 'PENDIENTE', origen: 'MANUAL', creadoPorId: usuarioId, creadoEn: new Date() },
    });
    return { ok: true, id: otra.id };
  }
  if (otra) return { ok: false, errores: mensajeRepetida(datos) };
  try {
    const o = await prisma.ordenTrabajo.create({
      data: {
        ...datosFicha(datos),
        origen: 'MANUAL',
        creadoPorId: usuarioId,
        // Los subprocesos de siempre quedan creados desde el principio, sin iniciar.
        subprocesos: { create: SUBPROCESOS_FIJOS.map((tipo) => ({ tipo })) },
      },
      select: { id: true },
    });
    return { ok: true, id: o.id };
  } catch (e) {
    if (e?.code === 'P2002') return { ok: false, errores: mensajeRepetida(datos) };
    throw e;
  }
}

const CERRADA = 'Esta orden de trabajo ya está cerrada y no se puede editar';

/** Lee la orden y la aparta hasta terminar la transacción, para que nadie más la cambie a la vez. */
async function apartarOrden(tx, id) {
  await tx.$queryRaw`SELECT id FROM ordenes_trabajo WHERE id = ${id} FOR UPDATE`;
  return tx.ordenTrabajo.findUnique({ where: { id }, include: { ordenCorte: { select: { id: true } } } });
}

/** Guarda en el historial lo que alguien cambió en la página. */
async function anotarCambios(tx, id, usuarioId, antes, despues) {
  const cambios = diferenciasFicha(antes, { ...antes, ...despues });
  if (cambios.length) await tx.cambioFicha.create({ data: { ordenTrabajoId: id, origen: 'PAGINA', usuarioId, cambios } });
}

/** huella: la de la ficha cuando se abrió el formulario; si ya es otra, no se guarda encima. */
export async function actualizarOrdenTrabajo(id, datos, { conPrecios = false, usuarioId = null, huella = null } = {}) {
  const otra = await prisma.ordenTrabajo.findUnique({ where: { op_referencia: { op: datos.op, referencia: datos.referencia } }, select: { id: true } });
  if (otra && otra.id !== id) return { ok: false, errores: mensajeRepetida(datos) };
  try {
    return await prisma.$transaction(async (tx) => {
      const actual = await apartarOrden(tx, id);
      if (!actual) return { ok: false, errores: { general: 'La orden de trabajo no existe' } };
      if (actual.estado === 'FINALIZADA' || actual.estado === 'ANULADA') return { ok: false, errores: { general: CERRADA } };
      if (huella && huella !== huellaFicha(actual)) {
        return { ok: false, errores: { general: 'La ficha cambió mientras la editabas (Diseño guardó el Excel o alguien más la editó). No se guardó nada: vuelve a cargar la página y haz tus cambios sobre la ficha nueva' } };
      }
      const telas = conPrecios ? datos.telas : conservarPrecios(datos.telas, Array.isArray(actual.telas) ? actual.telas : []);
      const ficha = datosFicha({ ...datos, telas });
      await tx.ordenTrabajo.update({ where: { id }, data: ficha });
      // La hoja de corte ya hecha lleva la OP de la orden de trabajo.
      if (actual.ordenCorte) await tx.ordenCorte.update({ where: { id: actual.ordenCorte.id }, data: { op: datos.op } });
      await anotarCambios(tx, id, usuarioId, actual, ficha);
      return { ok: true, id };
    }, OPCIONES_TX);
  } catch (e) {
    if (e?.code === 'P2002') return { ok: false, errores: mensajeRepetida(datos) };
    throw e;
  }
}

/**
 * Cambia la proporción de las tallas de la ficha en cualquier momento antes de finalizar. Sin proporción, la
 * talla no va. No toca lo que Corte escribió en la hoja (la fila REAL y el total de prendas). cambios: [{ talla, antes, proporcion }]; `antes`
 * es lo que se veía al editar: si ya es otra cosa, no se guarda encima.
 */
export async function editarTallasOrden(id, cambios, usuarioId) {
  return prisma.$transaction(async (tx) => {
    const actual = await apartarOrden(tx, id);
    if (!actual) return { ok: false, error: 'La orden de trabajo no existe' };
    if (actual.estado === 'FINALIZADA' || actual.estado === 'ANULADA') return { ok: false, error: CERRADA };
    let tallas = (Array.isArray(actual.tallas) ? actual.tallas : []).map((t) => ({ ...t }));
    for (const c of cambios) {
      const talla = claveTalla(c.talla);
      const fila = tallas.find((t) => claveTalla(t.talla) === talla);
      const hay = String(fila?.proporcion ?? '').trim();
      if (hay !== c.antes) {
        return { ok: false, error: `Las tallas cambiaron mientras las editabas: la ${talla} ahora está en ${hay || 'blanco'}. No se guardó nada; revisa y vuelve a editar.` };
      }
      if (fila) fila.proporcion = c.proporcion;
      else if (c.proporcion) tallas.push({ talla, proporcion: c.proporcion });
    }
    // Una talla fuera de las de siempre que quedó vacía sale de la ficha; las demás conservan su columna.
    const vaciadas = new Set(cambios.filter((c) => !c.proporcion).map((c) => claveTalla(c.talla)));
    tallas = tallas.filter((t) => t.real || Number.isInteger(t.totalReal) || TALLAS_IMPRESION.includes(claveTalla(t.talla)) || !vaciadas.has(claveTalla(t.talla)));
    const lugar = (t) => (TALLAS_CORTE.indexOf(claveTalla(t.talla)) + 1 || TALLAS_CORTE.length + 1);
    tallas.sort((a, b) => lugar(a) - lugar(b));
    await tx.ordenTrabajo.update({ where: { id }, data: { tallas } });
    await anotarCambios(tx, id, usuarioId, actual, { tallas });
    return { ok: true };
  }, OPCIONES_TX);
}

/** El encargado de cortes inicia la orden: sale de pendientes y se abren sus subprocesos. */
export async function iniciarOrdenTrabajo(id, usuarioId) {
  const r = await prisma.ordenTrabajo.updateMany({
    where: { id, estado: 'PENDIENTE' },
    data: { estado: 'EN_PROCESO', iniciadaEn: new Date(), iniciadaPorId: usuarioId },
  });
  return r.count ? { ok: true } : { ok: false, error: 'La orden ya se había iniciado o no está pendiente' };
}

/** Una OP histórica (vieja, de la carpeta de Diseño) que se va a volver a cortar: pasa a pendientes. */
export async function mandarAPendientes(id) {
  const r = await prisma.ordenTrabajo.updateMany({ where: { id, estado: 'HISTORICA' }, data: { estado: 'PENDIENTE' } });
  return r.count ? { ok: true } : { ok: false, error: 'Solo una orden histórica se puede mandar a pendientes' };
}

/** El admin de cortes ya vio que Diseño cambió el Excel de una orden en proceso o finalizada. */
export async function quitarAvisoCambioDiseno(id) {
  await prisma.$transaction([
    prisma.ordenTrabajo.updateMany({ where: { id }, data: { cambioDisenoEn: null } }),
    prisma.cambioFicha.updateMany({ where: { ordenTrabajoId: id, revisado: false }, data: { revisado: true } }),
  ]);
  return { ok: true };
}

/** Anula una orden pendiente (por ejemplo, si Diseño la montó por error). */
export async function anularOrdenTrabajo(id) {
  const r = await prisma.ordenTrabajo.updateMany({ where: { id, estado: 'PENDIENTE' }, data: { estado: 'ANULADA' } });
  return r.count ? { ok: true } : { ok: false, error: 'Solo se puede anular una orden pendiente (que nadie haya iniciado)' };
}

/** Lee la orden y su subproceso para cambiar tiempos (con las reglas de qué se puede hacer). */
async function subprocesoPara(ordenId, tipo, tx = prisma) {
  const orden = await tx.ordenTrabajo.findUnique({
    where: { id: ordenId },
    select: { id: true, estado: true, subprocesos: { select: { id: true, tipo: true, iniciadoEn: true, terminadoEn: true } } },
  });
  if (!orden) return { error: 'La orden de trabajo no existe' };
  let sub = orden.subprocesos.find((s) => s.tipo === tipo);
  // Uno opcional solo existe si el administrador de cortes se lo agregó a la orden.
  if (!sub && SUBPROCESOS_OPCIONALES.includes(tipo)) return { error: `Esta orden no lleva ${NOMBRE_SUBPROCESO[tipo]}: primero agréguenlo` };
  if (!sub) sub = await tx.subprocesoOrden.create({ data: { ordenTrabajoId: ordenId, tipo }, select: { id: true, tipo: true, iniciadoEn: true, terminadoEn: true } });
  return { orden, sub };
}

// La base puede estar en la nube: se da margen a la transacción.
const OPCIONES_TX = { maxWait: 10_000, timeout: 30_000 };

/** Agrega a la orden un subproceso que no llevan todas (Corte cenefa), porque la referencia lo necesita. */
export async function agregarSubproceso(ordenId, tipo) {
  if (!SUBPROCESOS_OPCIONALES.includes(tipo)) return { ok: false, error: 'Ese subproceso ya lo llevan todas las órdenes' };
  return prisma.$transaction(async (tx) => {
    const orden = await apartarOrden(tx, ordenId);
    if (!orden) return { ok: false, error: 'La orden de trabajo no existe' };
    if (orden.estado !== 'EN_PROCESO') return { ok: false, error: 'Solo se agrega a una orden en proceso' };
    await tx.subprocesoOrden.upsert({ where: { ordenTrabajoId_tipo: { ordenTrabajoId: ordenId, tipo } }, update: {}, create: { ordenTrabajoId: ordenId, tipo } });
    return { ok: true };
  }, OPCIONES_TX);
}

/** Quita de la orden un subproceso que se agregó por error, mientras nadie haya trabajado en él. */
export async function quitarSubproceso(ordenId, tipo) {
  if (!SUBPROCESOS_OPCIONALES.includes(tipo)) return { ok: false, error: `${NOMBRE_SUBPROCESO[tipo]} lo llevan todas las órdenes: no se puede quitar` };
  return prisma.$transaction(async (tx) => {
    const orden = await apartarOrden(tx, ordenId);
    if (!orden) return { ok: false, error: 'La orden de trabajo no existe' };
    if (orden.estado !== 'EN_PROCESO') return { ok: false, error: 'Solo se quita de una orden en proceso' };
    // Iniciarlo mientras tanto lo deja con tiempo: ahí ya no se borra.
    const r = await tx.subprocesoOrden.deleteMany({ where: { ordenTrabajoId: ordenId, tipo, iniciadoEn: null, tramos: { none: {} } } });
    if (!r.count && (await tx.subprocesoOrden.count({ where: { ordenTrabajoId: ordenId, tipo } }))) {
      return { ok: false, error: `${NOMBRE_SUBPROCESO[tipo]} ya tiene tiempo contado: no se puede quitar` };
    }
    return { ok: true };
  }, OPCIONES_TX);
}

/**
 * Iniciar, continuar o sumar personas a un subproceso. Cada persona empieza su tramo ahora. Una
 * persona hace una sola tarea a la vez: si tiene tiempo corriendo en otra, primero termina o sale de ella.
 * Después de la hora de salida (6:00 p. m.) no se inicia ningún tiempo.
 */
export async function trabajarEnSubproceso(ordenId, tipo, cortadorIds) {
  await cerrarTramosVencidos();
  if (pasoLaSalida()) {
    return { ok: false, error: `La jornada de la sala termina a las ${textoSalida()}: después de esa hora no se cuenta tiempo. Se sigue mañana.` };
  }
  const personas = await prisma.cortador.findMany({ where: { id: { in: cortadorIds }, activo: true }, select: { id: true, nombre: true } });
  if (personas.length !== cortadorIds.length) return { ok: false, error: 'Alguna persona no existe o está inactiva' };
  return prisma.$transaction(async (tx) => {
    const { orden, sub, error } = await subprocesoPara(ordenId, tipo, tx);
    if (error) return { ok: false, error };
    const regla = puedeTrabajar(orden.estado, tipo, orden.subprocesos);
    if (!regla.ok) return { ok: false, error: regla.motivo };
    const ahora = new Date();
    // Una persona trabaja en una sola tarea a la vez: para empezar otra, primero termina o sale de la que
    // tiene (se le quita con ✕, se pausa o se termina ese subproceso). Los que ya están aquí no se repiten.
    const abiertos = await tx.tramoTrabajo.findMany({
      where: { cortadorId: { in: cortadorIds }, fin: null },
      select: { cortadorId: true, subprocesoId: true, subproceso: { select: { tipo: true, orden: { select: { id: true, op: true } } } } },
    });
    const ocupados = abiertos.filter((t) => t.subprocesoId !== sub.id);
    if (ocupados.length) {
      const nombre = (id) => personas.find((p) => p.id === id)?.nombre ?? 'Alguien';
      const donde = (t) => `${NOMBRE_SUBPROCESO[t.subproceso.tipo]}${t.subproceso.orden.id === ordenId ? '' : ` de la OP ${t.subproceso.orden.op}`}`;
      const lista = ocupados.map((t) => `${nombre(t.cortadorId)} está en ${donde(t)}`).join('; ');
      return { ok: false, error: `${lista}. Cada persona hace una tarea a la vez: primero termina o sale de esa tarea.` };
    }
    const yaAqui = new Set(abiertos.map((t) => t.cortadorId));
    const nuevos = cortadorIds.filter((id) => !yaAqui.has(id));
    if (nuevos.length) await tx.tramoTrabajo.createMany({ data: nuevos.map((cortadorId) => ({ subprocesoId: sub.id, cortadorId, inicio: ahora })) });
    if (!sub.iniciadoEn) await tx.subprocesoOrden.update({ where: { id: sub.id }, data: { iniciadoEn: ahora } });
    return { ok: true };
  }, OPCIONES_TX);
}

/** Una persona sale del subproceso (su tramo se cierra; los demás siguen). */
export async function quitarPersona(ordenId, tipo, cortadorId) {
  const { sub, error } = await subprocesoPara(ordenId, tipo);
  if (error) return { ok: false, error };
  await prisma.tramoTrabajo.updateMany({ where: { subprocesoId: sub.id, cortadorId, fin: null }, data: { fin: new Date(), cierre: 'QUITADO' } });
  return { ok: true };
}

/** Pausa el subproceso: se cierran los tramos de todos los que estaban en él. */
export async function pausarSubproceso(ordenId, tipo) {
  const { sub, error } = await subprocesoPara(ordenId, tipo);
  if (error) return { ok: false, error };
  await prisma.tramoTrabajo.updateMany({ where: { subprocesoId: sub.id, fin: null }, data: { fin: new Date(), cierre: 'PAUSA' } });
  return { ok: true };
}

/** Termina el subproceso. Solo si se inició (hay tiempo contado); Trazo terminado abre los demás. */
export async function terminarSubproceso(ordenId, tipo) {
  await cerrarTramosVencidos();
  return prisma.$transaction(async (tx) => {
    const { orden, sub, error } = await subprocesoPara(ordenId, tipo, tx);
    if (error) return { ok: false, error };
    if (orden.estado !== 'EN_PROCESO') return { ok: false, error: 'La orden de trabajo no está en proceso' };
    if (sub.terminadoEn) return { ok: false, error: `${NOMBRE_SUBPROCESO[tipo]} ya estaba terminado` };
    if (!sub.iniciadoEn) return { ok: false, error: `${NOMBRE_SUBPROCESO[tipo]} no se ha iniciado: primero presionen Iniciar para contar el tiempo` };
    const ahora = new Date();
    await tx.tramoTrabajo.updateMany({ where: { subprocesoId: sub.id, fin: null }, data: { fin: ahora, cierre: 'TERMINADO' } });
    await tx.subprocesoOrden.update({ where: { id: sub.id }, data: { terminadoEn: ahora } });
    return { ok: true };
  }, OPCIONES_TX);
}

/**
 * Vuelve a abrir un subproceso terminado por error (no cambia sus tiempos). No se puede reabrir
 * Trazo si los otros ya empezaron, ni nada de una orden finalizada.
 */
export async function reabrirSubproceso(ordenId, tipo) {
  const { orden, sub, error } = await subprocesoPara(ordenId, tipo);
  if (error) return { ok: false, error };
  if (orden.estado !== 'EN_PROCESO') return { ok: false, error: 'Solo se reabre un subproceso de una orden en proceso' };
  if (!sub.terminadoEn) return { ok: true };
  if (tipo === 'TRAZO' && orden.subprocesos.some((s) => s.tipo !== 'TRAZO' && s.iniciadoEn)) {
    return { ok: false, error: 'No se puede reabrir Trazo: los otros subprocesos ya empezaron' };
  }
  await prisma.subprocesoOrden.update({ where: { id: sub.id }, data: { terminadoEn: null } });
  return { ok: true };
}

/** Guarda la nota de un subproceso (lo que quieran dejar anotado). */
export async function guardarNotaSubproceso(ordenId, tipo, nota) {
  const { sub, error } = await subprocesoPara(ordenId, tipo);
  if (error) return { ok: false, error };
  await prisma.subprocesoOrden.update({ where: { id: sub.id }, data: { nota: nota || null } });
  return { ok: true };
}

/**
 * Corrige la hora de un tramo (solo el administrador), con motivo. Queda anotado quién la cambió y
 * cómo estaba. Un tramo cerrado no se puede volver a abrir aquí.
 */
export async function corregirTramo(tramoId, { inicio, fin, motivo }, usuarioId) {
  const t = await prisma.tramoTrabajo.findUnique({
    where: { id: tramoId },
    select: { id: true, inicio: true, fin: true, cortadorId: true, subprocesoId: true, subproceso: { select: { tipo: true, orden: { select: { id: true, estado: true } } } } },
  });
  if (!t) return { ok: false, error: 'Ese tiempo no existe' };
  const orden = t.subproceso.orden;
  // Las horas se corrigen mientras la orden está en proceso (al finalizar, el tiempo queda en la hoja).
  if (orden.estado !== 'EN_PROCESO') return { ok: false, error: 'Solo se corrigen horas de una orden en proceso' };
  if (t.fin && !fin) return { ok: false, error: 'Escribe la hora final: un tiempo cerrado no se vuelve a abrir' };
  const nuevoInicio = new Date(inicio);
  const nuevoFin = fin ? new Date(fin) : null;
  // Una persona hace una tarea a la vez: con las horas nuevas no puede quedar en dos al mismo tiempo.
  const choque = await prisma.tramoTrabajo.findFirst({
    where: {
      cortadorId: t.cortadorId,
      id: { not: t.id },
      inicio: { lt: nuevoFin ?? new Date('9999-12-31') },
      OR: [{ fin: null }, { fin: { gt: nuevoInicio } }],
    },
    select: { id: true, subproceso: { select: { tipo: true, orden: { select: { op: true } } } } },
  });
  if (choque) {
    return {
      ok: false,
      error: `Con esas horas, la persona quedaría en dos tareas al mismo tiempo (se cruza con ${NOMBRE_SUBPROCESO[choque.subproceso.tipo]} de la OP ${choque.subproceso.orden.op})`,
    };
  }
  await prisma.$transaction([
    prisma.correccionTramo.create({
      data: { tramoId: t.id, inicioAntes: t.inicio, finAntes: t.fin, inicioNuevo: nuevoInicio, finNuevo: nuevoFin, motivo, usuarioId },
    }),
    prisma.tramoTrabajo.update({ where: { id: t.id }, data: { inicio: nuevoInicio, fin: nuevoFin } }),
  ]);
  return { ok: true, ordenId: orden.id };
}

/**
 * Lo que la hoja de corte toma de su orden de trabajo: la OP, el personal que trabajó en los
 * subprocesos y el tiempo (la suma de todos los subprocesos). -> null si la orden no existe.
 */
export async function datosParaHoja(ordenTrabajoId, db = prisma) {
  const o = await db.ordenTrabajo.findUnique({
    where: { id: ordenTrabajoId },
    select: {
      id: true,
      op: true,
      estado: true,
      ordenCorte: { select: { id: true } },
      subprocesos: { select: { tipo: true, terminadoEn: true, tramos: { select: { inicio: true, fin: true, cortadorId: true } } } },
    },
  });
  if (!o) return null;
  return {
    id: o.id,
    op: o.op,
    estado: o.estado,
    hojaId: o.ordenCorte?.id ?? null,
    trazoTerminado: trazoTerminado(o.subprocesos),
    cortadorIds: [...new Set(o.subprocesos.flatMap((s) => s.tramos.map((t) => t.cortadorId)))],
    tiempoSegundos: resumenTiempos(o.subprocesos).suma,
  };
}

/**
 * Tiempos de una orden de trabajo para el reporte de su hoja de corte: cada subproceso con quiénes lo
 * hicieron y cuánto duró, el total y de principio a fin. -> null si no existe.
 */
export async function tiemposDeOrdenTrabajo(id) {
  const o = await prisma.ordenTrabajo.findUnique({
    where: { id },
    select: {
      op: true,
      referencia: true,
      estado: true,
      subprocesos: { select: { tipo: true, tramos: { orderBy: { inicio: 'asc' }, select: { inicio: true, fin: true, cortador: CORTADOR } } } },
    },
  });
  if (!o) return null;
  return { op: o.op, referencia: o.referencia, estado: o.estado, ...tiemposDeLaOrden(o.subprocesos) };
}

/** Pone en la hoja de corte el personal y el tiempo de su orden de trabajo. */
async function sincronizarHoja(tx, ordenCorteId, datos) {
  await tx.ordenCorteCortador.deleteMany({ where: { ordenCorteId } });
  if (datos.cortadorIds.length) {
    await tx.ordenCorteCortador.createMany({ data: datos.cortadorIds.map((cortadorId) => ({ ordenCorteId, cortadorId })) });
  }
  await tx.ordenCorte.update({ where: { id: ordenCorteId }, data: { tiempoSegundos: datos.tiempoSegundos, cronometroDesde: null } });
}

/**
 * Finaliza la orden de trabajo: todos sus subprocesos terminados, su hoja de corte guardada y todos los
 * rollos con lo usado anotado (para que el inventario quede al día).
 */
export async function finalizarOrdenTrabajo(id, usuarioId) {
  const o = await prisma.ordenTrabajo.findUnique({ where: { id }, include: INCLUIR });
  if (!o) return { ok: false, error: 'La orden de trabajo no existe' };
  if (o.estado !== 'EN_PROCESO') return { ok: false, error: 'La orden de trabajo no está en proceso' };
  const faltan = subprocesosDe(o.subprocesos).filter((tipo) => !o.subprocesos.find((s) => s.tipo === tipo)?.terminadoEn).map((t) => NOMBRE_SUBPROCESO[t]);
  if (faltan.length) return { ok: false, error: `Falta terminar: ${faltan.join(', ')}` };
  if (!o.ordenCorte) return { ok: false, error: 'Falta llenar la hoja de corte de cierre' };
  const sinHoja = (await rollosSinHoja(id)).length;
  if (sinHoja) {
    return { ok: false, error: `${sinHoja} rollo(s) escaneados en Extendido no están en la hoja de corte: edítala y anota cuánto se usó de cada uno` };
  }
  if (o.ordenCorte._count.salidasRollo) {
    return { ok: false, error: `En la hoja de corte faltan ${o.ordenCorte._count.salidasRollo} rollo(s) por anotar cuánto se usó` };
  }
  const datos = await datosParaHoja(id);
  await prisma.$transaction(async (tx) => {
    // La hoja queda con el tiempo final de los subprocesos y todo el personal que trabajó.
    await sincronizarHoja(tx, o.ordenCorte.id, datos);
    await tx.ordenTrabajo.update({ where: { id }, data: { estado: 'FINALIZADA', finalizadaEn: new Date(), finalizadaPorId: usuarioId } });
  }, OPCIONES_TX);
  return { ok: true };
}

/**
 * ¿Se puede llenar la hoja de cierre? Trazo terminado y la orden en proceso, sin hoja todavía.
 * La orden trae sus rollos (los escaneados en Extendido llegan solos al tendido de la hoja).
 */
export async function ordenParaCierre(id) {
  const o = await obtenerOrdenTrabajo(id);
  if (!o) return { error: 'La orden de trabajo no existe' };
  if (o.estado !== 'EN_PROCESO') return { error: 'La orden de trabajo no está en proceso', orden: o };
  if (o.ordenCorte) return { error: 'Esta orden de trabajo ya tiene su hoja de corte', orden: o };
  if (!trazoTerminado(o.subprocesos)) return { error: 'Primero debe terminar el Trazo', orden: o };
  return { orden: o };
}
