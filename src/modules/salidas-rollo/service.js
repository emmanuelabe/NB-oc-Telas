// Salidas de rollos para corte. Solo este módulo escribe en la tabla "salidas_rollo" (las órdenes de
// corte solo leen las salidas de cada rollo con SALIDAS_PARA_SALDO de ./saldo.js).
// - El cortador líder escanea el QR del rollo al sacarlo de bodega y escoge la orden de corte:
//   el rollo sale del inventario y queda "por cerrar" (alerta en Corte).
// - Al cerrarlo se anota cuántos metros se usaron (se restan del saldo y se guarda el saldo nuevo)
//   o que se gastó todo. Si quedan metros, el rollo vuelve a bodega con el mismo QR.
// - Saldo de un rollo = metrosQuedan de su última salida cerrada, o su metraje si nunca ha salido.
import { prisma } from '@/lib/prisma';
import { redondear } from '@/lib/reglas';
import { idRollo, idRolloSinOc, deFechaDB } from '@/lib/formato';
import { codigoOrdenCorte } from '@/lib/corte';
import { saldoDe } from './saldo';

const num = (v) => (v === null || v === undefined ? null : Number(v));

// Estados de pedido cuyos rollos aceptados entraron a bodega (la misma regla del tendido).
const ESTADOS_CON_ROLLOS = ['RECIBIDA', 'RECIBIDA_PARCIAL', 'POR_VERIFICAR'];

const SELECT_ROLLO_PEDIDO = {
  id: true,
  numero: true,
  metraje: true,
  devuelto: true,
  registro: { select: { id: true } },
  detalle: {
    select: {
      resultado: true,
      _count: { select: { rollos: true } },
      ordenDetalle: {
        select: {
          tela: { select: { referencia: true, color: true } },
          orden: { select: { numero: true, estado: true, proveedor: { select: { nombre: true } } } },
        },
      },
    },
  },
};
const SELECT_ROLLO_SIN_OC = {
  id: true,
  metraje: true,
  registro: { select: { id: true } },
  tela: { select: { referencia: true, color: true } },
};

/** Datos comunes de un rollo (de pedido o sin OC) para mostrar. */
function datosRollo(tipo, r) {
  if (tipo === 'R') {
    const d = r.detalle;
    return {
      tipo,
      id: r.id,
      codigo: idRollo(r.id),
      tela: d.ordenDetalle.tela.referencia,
      color: d.ordenDetalle.tela.color ?? '',
      pedido: d.ordenDetalle.orden.numero,
      proveedor: d.ordenDetalle.orden.proveedor.nombre,
      numero: r.numero,
      total: d._count.rollos,
      metraje: num(r.metraje),
      registrado: Boolean(r.registro),
    };
  }
  return {
    tipo,
    id: r.id,
    codigo: idRolloSinOc(r.id),
    tela: r.tela.referencia,
    color: r.tela.color ?? '',
    pedido: null,
    proveedor: null,
    numero: null,
    total: null,
    metraje: num(r.metraje),
    registrado: Boolean(r.registro),
  };
}

const dondeRollo = (tipo, id) => (tipo === 'R' ? { recepcionRolloId: id } : { rolloSinOcId: id });

/** Última salida del rollo (abierta o cerrada) o null. */
function ultimaSalida(db, tipo, id) {
  return db.salidaRollo.findFirst({
    where: dondeRollo(tipo, id),
    orderBy: { id: 'desc' },
    select: {
      id: true,
      metrosAntes: true,
      metrosQuedan: true,
      cerradoEn: true,
      sacadoEn: true,
      sacadoPor: { select: { nombre: true } },
      ordenCorte: { select: { id: true, op: true, referencia: true } },
    },
  });
}


/** Lee el rollo (con bloqueo si se pasa una transacción) y revisa si se puede sacar. */
async function revisarRollo(db, tipo, id) {
  const r =
    tipo === 'R'
      ? await db.recepcionRollo.findUnique({ where: { id }, select: SELECT_ROLLO_PEDIDO })
      : await db.rolloSinOc.findUnique({ where: { id }, select: SELECT_ROLLO_SIN_OC });
  if (!r) return { error: `No existe el rollo ${tipo === 'R' ? idRollo(id) : idRolloSinOc(id)}.` };
  const rollo = datosRollo(tipo, r);
  if (tipo === 'R') {
    if (r.devuelto || r.detalle.resultado !== 'ACEPTADA') return { rollo, error: `El rollo ${rollo.codigo} se devolvió al proveedor: no está en bodega.` };
    if (!ESTADOS_CON_ROLLOS.includes(r.detalle.ordenDetalle.orden.estado)) {
      return { rollo, error: `El pedido ${rollo.pedido} del rollo ${rollo.codigo} no se ha recibido.` };
    }
  }
  const ultima = await ultimaSalida(db, tipo, id);
  if (ultima && !ultima.cerradoEn) {
    const orden = codigoOrdenCorte(ultima.ordenCorte.op, ultima.ordenCorte.referencia);
    return {
      rollo,
      error: `El rollo ${rollo.codigo} ya está en corte (orden ${orden}, lo sacó ${ultima.sacadoPor.nombre}). Ciérralo antes de volver a sacarlo.`,
    };
  }
  const saldo = saldoDe(rollo.metraje, ultima);
  if (saldo !== null && saldo <= 0) return { rollo, error: `El rollo ${rollo.codigo} ya se gastó todo.` };
  return { rollo: { ...rollo, saldo, yaSalio: Boolean(ultima) } };
}

/** Telas de la orden de corte (referencia y las telas del tendido), en mayúscula. */
const telasDeOrden = (o) =>
  new Set(
    [o.referencia, ...(o.tela ?? '').split(',')]
      .map((t) => t.trim().toUpperCase())
      .filter(Boolean),
  );

/**
 * Información de un rollo escaneado antes de sacarlo, con avisos (no bloquean) y el error que impide
 * sacarlo, si lo hay. -> { rollo, error, avisos: [] }
 */
export async function consultarRollo(tipo, id, ordenCorteId) {
  const res = await revisarRollo(prisma, tipo, id);
  const avisos = [];
  if (res.rollo && !res.error) {
    if (!res.rollo.registrado) avisos.push('Este rollo no se había escaneado al llegar a bodega.');
    if (res.rollo.saldo === null) avisos.push('Este rollo no tiene metros anotados.');
    if (ordenCorteId) {
      const o = await prisma.ordenCorte.findUnique({ where: { id: ordenCorteId }, select: { referencia: true, tela: true } });
      if (o && !telasDeOrden(o).has(res.rollo.tela.toUpperCase())) {
        avisos.push(`La orden es de ${[...telasDeOrden(o)].join(', ')} y este rollo es de ${res.rollo.tela}.`);
      }
    }
  }
  return { rollo: res.rollo ?? null, error: res.error ?? null, avisos };
}

/** Saca el rollo de bodega para la orden de corte. -> { ok, error?, codigo? } */
export async function sacarRollo(usuarioId, { tipo, id, ordenCorteId }) {
  const orden = await prisma.ordenCorte.findUnique({ where: { id: ordenCorteId }, select: { id: true } });
  if (!orden) return { ok: false, error: 'Escoge una orden de corte que exista.' };
  return prisma.$transaction(async (tx) => {
    // Bloquea el rollo para que dos personas no lo saquen al mismo tiempo.
    if (tipo === 'R') await tx.$queryRaw`SELECT id FROM recepciones_rollos WHERE id = ${id} FOR UPDATE`;
    else await tx.$queryRaw`SELECT id FROM rollos_sin_oc WHERE id = ${id} FOR UPDATE`;
    const res = await revisarRollo(tx, tipo, id);
    if (res.error) return { ok: false, error: res.error };
    await tx.salidaRollo.create({
      data: { ...dondeRollo(tipo, id), ordenCorteId, metrosAntes: res.rollo.saldo, sacadoPorId: usuarioId },
    });
    return { ok: true, codigo: res.rollo.codigo };
  });
}

/**
 * Cierra una salida: se gastó todo, o se usaron `metrosUsados` (se restan del saldo).
 * Si el rollo no tenía metros anotados, en vez de restar se pide `metrosQuedan`.
 * -> { ok, error?, codigo?, quedan? }
 */
export async function cerrarSalida(usuarioId, { salidaId, gastoTodo, metrosUsados, metrosQuedan }) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM salidas_rollo WHERE id = ${salidaId} FOR UPDATE`;
    const s = await tx.salidaRollo.findUnique({
      where: { id: salidaId },
      select: { id: true, cerradoEn: true, metrosAntes: true, recepcionRolloId: true, rolloSinOcId: true },
    });
    if (!s) return { ok: false, error: 'No se encontró esa salida.' };
    const codigo = s.recepcionRolloId ? idRollo(s.recepcionRolloId) : idRolloSinOc(s.rolloSinOcId);
    if (s.cerradoEn) return { ok: false, error: `El rollo ${codigo} ya se había cerrado.` };
    const antes = num(s.metrosAntes);

    let usados = null;
    let quedan = 0;
    if (gastoTodo) {
      usados = antes;
    } else if (antes === null) {
      // Rollo sin metros anotados: no hay de dónde restar, se anota lo que quedó.
      if (metrosQuedan === null || metrosQuedan === undefined) return { ok: false, error: 'Escribe cuántos metros quedaron en el rollo.' };
      usados = metrosUsados ?? null;
      quedan = redondear(metrosQuedan);
    } else {
      if (metrosUsados === null || metrosUsados === undefined) return { ok: false, error: 'Escribe cuántos metros se usaron.' };
      if (metrosUsados > antes) {
        return { ok: false, error: `El rollo ${codigo} solo tenía ${antes} m. Si se usó todo, marca "Se gastó todo".` };
      }
      usados = redondear(metrosUsados);
      quedan = redondear(antes - usados);
    }

    await tx.salidaRollo.update({
      where: { id: s.id },
      data: {
        gastoTodo: Boolean(gastoTodo) || quedan === 0,
        metrosUsados: usados,
        metrosQuedan: quedan,
        cerradoPorId: usuarioId,
        cerradoEn: new Date(),
      },
    });
    return { ok: true, codigo, quedan };
  });
}

const SELECT_SALIDA = {
  id: true,
  metrosAntes: true,
  sacadoEn: true,
  gastoTodo: true,
  metrosUsados: true,
  metrosQuedan: true,
  cerradoEn: true,
  sacadoPor: { select: { nombre: true } },
  cerradoPor: { select: { nombre: true } },
  ordenCorte: { select: { id: true, op: true, referencia: true } },
  recepcionRollo: { select: SELECT_ROLLO_PEDIDO },
  rolloSinOc: { select: SELECT_ROLLO_SIN_OC },
};

function datosSalida(s) {
  const rollo = s.recepcionRollo ? datosRollo('R', s.recepcionRollo) : datosRollo('SOC', s.rolloSinOc);
  return {
    id: s.id,
    rollo,
    orden: { id: s.ordenCorte.id, codigo: codigoOrdenCorte(s.ordenCorte.op, s.ordenCorte.referencia) },
    metrosAntes: num(s.metrosAntes),
    sacadoEn: s.sacadoEn.toISOString(),
    sacadoPor: s.sacadoPor.nombre,
    gastoTodo: s.gastoTodo,
    metrosUsados: num(s.metrosUsados),
    metrosQuedan: num(s.metrosQuedan),
    cerradoEn: s.cerradoEn?.toISOString() ?? null,
    cerradoPor: s.cerradoPor?.nombre ?? null,
  };
}

/** Rollos que salieron y faltan por cerrar (los más antiguos primero). */
export async function listarPorCerrar(ordenCorteId = null) {
  const filas = await prisma.salidaRollo.findMany({
    where: { cerradoEn: null, ...(ordenCorteId ? { ordenCorteId } : {}) },
    orderBy: { id: 'asc' },
    select: SELECT_SALIDA,
  });
  return filas.map(datosSalida);
}

/** Últimas salidas cerradas (las más recientes primero). */
export async function listarCerradas(limite = 15) {
  const filas = await prisma.salidaRollo.findMany({
    where: { cerradoEn: { not: null } },
    orderBy: { cerradoEn: 'desc' },
    take: limite,
    select: SELECT_SALIDA,
  });
  return filas.map(datosSalida);
}

/** Todas las salidas de una orden de corte (abiertas y cerradas), en el orden en que salieron. */
export async function salidasDeOrden(ordenCorteId) {
  const filas = await prisma.salidaRollo.findMany({ where: { ordenCorteId }, orderBy: { id: 'asc' }, select: SELECT_SALIDA });
  return filas.map(datosSalida);
}

/** Cuántos rollos faltan por cerrar (para la alerta del menú). */
export function contarPorCerrar() {
  return prisma.salidaRollo.count({ where: { cerradoEn: null } });
}

/** Cuántas salidas tiene una orden (si tiene, la orden no se puede eliminar). */
export function contarSalidasDeOrden(ordenCorteId) {
  return prisma.salidaRollo.count({ where: { ordenCorteId } });
}

/** Órdenes de corte para escoger al sacar un rollo (las más recientes primero). */
export async function ordenesParaSalida(limite = 150) {
  const ordenes = await prisma.ordenCorte.findMany({
    orderBy: { id: 'desc' },
    take: limite,
    select: { id: true, op: true, referencia: true, tela: true, fecha: true, descripcion: true },
  });
  return ordenes.map((o) => ({
    id: o.id,
    codigo: codigoOrdenCorte(o.op, o.referencia),
    fecha: deFechaDB(o.fecha),
    descripcion: o.descripcion ?? '',
    telas: [...telasDeOrden(o)].join(', '),
  }));
}
