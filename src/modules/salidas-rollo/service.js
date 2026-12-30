// Salidas de rollos para corte. Solo este módulo escribe en la tabla "salidas_rollo" (las órdenes de
// corte solo leen las salidas de cada rollo con SALIDAS_PARA_SALDO de ./saldo.js).
// - Cada rollo que se escanea en el tendido de una orden de corte (Corte → Nueva orden) sale de bodega
//   para esa orden: queda una salida con los metros que tenía (metrosAntes).
// - En la misma orden se anota cuánto se usó de cada rollo, o que se gastó todo. El sistema calcula lo
//   que quedó: si sobró tela, el rollo vuelve a bodega con el mismo QR; si no, queda agotado.
//   Mientras no se anote, el rollo queda "en corte" (alerta en Corte).
// - En una orden de trabajo, el rollo se escanea en Extendido: sale de bodega para esa orden de trabajo
//   (ordenTrabajoId) antes de que exista su hoja de corte. Al guardar la hoja queda también con ella
//   (ordenCorteId) y ahí se anota cuánto se usó.
// - Si un rollo sale sin que nadie lo hubiera registrado con el escáner, queda registrado ahí mismo: así lo
//   que sobre aparece en el inventario.
// - Saldo de un rollo = metrosQuedan de su última salida cerrada, o su metraje si nunca ha salido.
import { prisma } from '@/lib/prisma';
import { idRollo, idRolloSinOc } from '@/lib/formato';
import { codigoOrdenCorte } from '@/lib/corte';
import { registrarSiFalta } from '@/modules/escaneos/service';
import { saldoDe, calcularUso } from './saldo';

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
const claveRollo = (tipo, id) => `${tipo}-${id}`;
const claveSalida = (s) => (s.recepcionRolloId ? claveRollo('R', s.recepcionRolloId) : claveRollo('SOC', s.rolloSinOcId));
const codigoRollo = (tipo, id) => (tipo === 'R' ? idRollo(id) : idRolloSinOc(id));
// "11954-LICRA" (hoja de corte) u "OP 11903 (Extendido)" (rollo escaneado en una orden de trabajo sin hoja).
const codigoOrden = (s) =>
  s.ordenCorte
    ? codigoOrdenCorte(s.ordenCorte.op, s.ordenCorte.referencia)
    : s.ordenTrabajo
      ? `OP ${s.ordenTrabajo.op} (Extendido)`
      : '—';
const SELECT_ORDENES = { ordenCorte: { select: { op: true, referencia: true } }, ordenTrabajo: { select: { op: true, referencia: true } } };
/** ¿La salida es de esta hoja de corte o de su orden de trabajo? */
const esDe = (ordenCorteId, ordenTrabajoId) => (s) =>
  Boolean((ordenCorteId && s.ordenCorteId === ordenCorteId) || (ordenTrabajoId && s.ordenTrabajoId === ordenTrabajoId));

/** Error que deshace el guardado de una orden de corte cuando algún rollo no cuadra. */
export class ErrorSalidas extends Error {
  constructor(errores) {
    super(errores.join(' '));
    this.errores = errores;
  }
}

/** ¿Lo guardado en la salida es lo mismo que lo que se anotó ahora? */
function mismoUso(s, uso) {
  if (uso.abierto) return !s.cerradoEn;
  return (
    Boolean(s.cerradoEn) &&
    s.gastoTodo === uso.gastoTodo &&
    num(s.metrosUsados) === uso.metrosUsados &&
    num(s.metrosQuedan) === uso.metrosQuedan
  );
}

/**
 * Revisa los rollos del tendido de una orden de corte y arma los cambios a sus salidas, sin guardar:
 * - rollo nuevo en la orden: sale de bodega con su saldo (debe estar en bodega y tener metros);
 * - rollo que ya estaba: se actualiza lo usado (si no se usó después en otra orden);
 * - rollo que se quitó del tendido: se borra su salida y vuelve a como estaba.
 * rollos: [{ tipo, id, usados, gastoTodo, quedan }]; previos: [{ tipo, id }] que la orden ya tenía.
 * ordenTrabajoId: si la hoja es de una orden de trabajo, los rollos que salieron en su Extendido
 * cuentan como de esta hoja.
 * -> { errores: [], pasos: [] }
 */
async function planearSalidas(db, ordenCorteId, rollos, previos = [], ordenTrabajoId = null) {
  const propiaDe = esDe(ordenCorteId, ordenTrabajoId);
  const actuales = new Set(rollos.map((r) => claveRollo(r.tipo, r.id)));
  const quitados = previos.filter((r) => !actuales.has(claveRollo(r.tipo, r.id)));
  const todos = [...rollos, ...quitados];
  const idsR = [...new Set(todos.filter((r) => r.tipo === 'R').map((r) => r.id))];
  const idsSoc = [...new Set(todos.filter((r) => r.tipo === 'SOC').map((r) => r.id))];
  if (!idsR.length && !idsSoc.length) return { errores: [], pasos: [] };

  const [pedidos, sinOc, salidas] = await Promise.all([
    idsR.length ? db.recepcionRollo.findMany({ where: { id: { in: idsR } }, select: SELECT_ROLLO_PEDIDO }) : [],
    idsSoc.length ? db.rolloSinOc.findMany({ where: { id: { in: idsSoc } }, select: SELECT_ROLLO_SIN_OC }) : [],
    db.salidaRollo.findMany({
      where: { OR: [{ recepcionRolloId: { in: idsR } }, { rolloSinOcId: { in: idsSoc } }] },
      orderBy: { id: 'asc' },
      select: {
        id: true,
        recepcionRolloId: true,
        rolloSinOcId: true,
        ordenCorteId: true,
        ordenTrabajoId: true,
        metrosAntes: true,
        metrosUsados: true,
        metrosQuedan: true,
        gastoTodo: true,
        cerradoEn: true,
        ...SELECT_ORDENES,
      },
    }),
  ]);
  const porId = { R: new Map(pedidos.map((r) => [r.id, r])), SOC: new Map(sinOc.map((r) => [r.id, r])) };
  const salidasDe = new Map();
  for (const s of salidas) {
    const k = claveSalida(s);
    if (!salidasDe.has(k)) salidasDe.set(k, []);
    salidasDe.get(k).push(s);
  }

  const errores = [];
  const pasos = [];
  for (const r of rollos) {
    const codigo = codigoRollo(r.tipo, r.id);
    const fila = porId[r.tipo].get(r.id);
    if (!fila) {
      errores.push(`El rollo ${codigo} no existe.`);
      continue;
    }
    const lista = salidasDe.get(claveRollo(r.tipo, r.id)) ?? [];
    const ultima = lista[lista.length - 1] ?? null;
    const propia = lista.findLast(propiaDe) ?? null;

    if (propia) {
      // Ya salió para esta orden: solo cambia lo que se anotó que se usó. Si salió en Extendido y aún
      // no tenía hoja, queda también con la hoja.
      const uso = calcularUso(num(propia.metrosAntes), r, `El rollo ${codigo}`);
      if (uso.error) errores.push(uso.error);
      else if (mismoUso(propia, uso) && (!ordenCorteId || propia.ordenCorteId === ordenCorteId)) continue;
      else if (propia.id !== ultima.id) {
        errores.push(`El rollo ${codigo} ya se usó después en la orden ${codigoOrden(ultima)}: no se puede cambiar lo que se usó en esta.`);
      } else pasos.push({ accion: 'actualizar', rollo: { tipo: r.tipo, id: r.id }, salidaId: propia.id, uso });
      continue;
    }

    // Rollo nuevo en la orden: sale de bodega con lo que le queda.
    const rollo = datosRollo(r.tipo, fila);
    if (r.tipo === 'R') {
      if (fila.devuelto || fila.detalle.resultado !== 'ACEPTADA') {
        errores.push(`El rollo ${codigo} se devolvió al proveedor: no está en bodega.`);
        continue;
      }
      if (!ESTADOS_CON_ROLLOS.includes(fila.detalle.ordenDetalle.orden.estado)) {
        errores.push(`El pedido ${rollo.pedido} del rollo ${codigo} no se ha recibido.`);
        continue;
      }
    }
    if (ultima && !ultima.cerradoEn) {
      errores.push(`El rollo ${codigo} está en corte en la orden ${codigoOrden(ultima)}: primero anoten allá cuánto se usó.`);
      continue;
    }
    const saldo = saldoDe(rollo.metraje, ultima);
    if (saldo !== null && saldo <= 0) {
      errores.push(`El rollo ${codigo} ya se gastó todo.`);
      continue;
    }
    const uso = calcularUso(saldo, r, `El rollo ${codigo}`);
    if (uso.error) errores.push(uso.error);
    else pasos.push({ accion: 'crear', rollo: { tipo: r.tipo, id: r.id }, metrosAntes: saldo, uso });
  }

  // Rollos que se quitaron del tendido: vuelven a como estaban antes de esta orden.
  for (const r of quitados) {
    const lista = salidasDe.get(claveRollo(r.tipo, r.id)) ?? [];
    const propia = lista.findLast(propiaDe);
    if (!propia) continue;
    const ultima = lista[lista.length - 1];
    if (propia.id !== ultima.id) {
      errores.push(
        `El rollo ${codigoRollo(r.tipo, r.id)} ya se usó después en la orden ${codigoOrden(ultima)}: no se puede quitar de esta.`,
      );
    } else pasos.push({ accion: 'borrar', salidaId: propia.id });
  }
  return { errores, pasos };
}

/** Lo que se guarda en la salida según lo anotado: abierta (en corte) o cerrada con lo que quedó. */
const datosCierre = (uso, usuarioId, ahora) =>
  uso.abierto
    ? { gastoTodo: false, metrosUsados: null, metrosQuedan: null, cerradoPorId: null, cerradoEn: null }
    : { gastoTodo: uso.gastoTodo, metrosUsados: uso.metrosUsados, metrosQuedan: uso.metrosQuedan, cerradoPorId: usuarioId, cerradoEn: ahora };

/**
 * Revisa, sin guardar nada, los rollos del tendido de una orden de corte (al crearla, ordenCorteId = null).
 * Devuelve los errores que impiden guardarla.
 */
export async function revisarSalidasOrden({ ordenCorteId = null, rollos, previos = [], ordenTrabajoId = null }) {
  const { errores } = await planearSalidas(prisma, ordenCorteId, rollos, previos, ordenTrabajoId);
  return errores;
}

/**
 * Guarda las salidas de los rollos de una orden de corte, dentro de la transacción que guarda la orden.
 * Bloquea los rollos (para que dos personas no los usen a la vez), los revisa otra vez y aplica los
 * cambios. Si algo no cuadra lanza ErrorSalidas y no se guarda nada.
 */
export async function guardarSalidasOrden(tx, { ordenCorteId, usuarioId, rollos, previos = [], ordenTrabajoId = null }) {
  const todos = [...rollos, ...previos];
  await bloquearRollos(tx, todos);
  const { errores, pasos } = await planearSalidas(tx, ordenCorteId, rollos, previos, ordenTrabajoId);
  if (errores.length) throw new ErrorSalidas(errores);
  const ahora = new Date();
  for (const p of pasos) {
    if (p.accion !== 'borrar') await registrarSiFalta(tx, p.rollo, usuarioId);
    if (p.accion === 'crear') {
      await tx.salidaRollo.create({
        data: {
          ...dondeRollo(p.rollo.tipo, p.rollo.id),
          ordenCorteId,
          ordenTrabajoId,
          metrosAntes: p.metrosAntes,
          sacadoPorId: usuarioId,
          ...datosCierre(p.uso, usuarioId, ahora),
        },
      });
    } else if (p.accion === 'actualizar') {
      await tx.salidaRollo.update({ where: { id: p.salidaId }, data: { ...datosCierre(p.uso, usuarioId, ahora), ordenCorteId } });
    } else {
      await tx.salidaRollo.delete({ where: { id: p.salidaId } });
    }
  }
}

/** Bloquea los rollos (FOR UPDATE) para que dos personas no los usen a la vez. */
async function bloquearRollos(tx, rollos) {
  const idsR = [...new Set(rollos.filter((r) => r.tipo === 'R').map((r) => r.id))];
  const idsSoc = [...new Set(rollos.filter((r) => r.tipo === 'SOC').map((r) => r.id))];
  if (idsR.length) await tx.$queryRaw`SELECT id FROM recepciones_rollos WHERE id = ANY(${idsR}) ORDER BY id FOR UPDATE`;
  if (idsSoc.length) await tx.$queryRaw`SELECT id FROM rollos_sin_oc WHERE id = ANY(${idsSoc}) ORDER BY id FOR UPDATE`;
}

/**
 * Antes de eliminar una orden de corte: borra sus salidas para que los rollos vuelvan a como estaban.
 * Los que salieron para una orden de trabajo (Extendido) no vuelven a bodega: siguen en corte en esa
 * orden de trabajo, sin lo anotado. No se puede si algún rollo se usó después en otra orden.
 * -> errores (vacío si se pudo).
 */
export async function liberarSalidasOrden(tx, ordenCorteId) {
  const propias = await tx.salidaRollo.findMany({
    where: { ordenCorteId },
    select: { id: true, recepcionRolloId: true, rolloSinOcId: true, ordenTrabajoId: true },
  });
  const errores = [];
  for (const s of propias) {
    const despues = await tx.salidaRollo.findFirst({
      where: {
        id: { gt: s.id },
        OR: [{ ordenCorteId: null }, { ordenCorteId: { not: ordenCorteId } }],
        ...(s.recepcionRolloId ? { recepcionRolloId: s.recepcionRolloId } : { rolloSinOcId: s.rolloSinOcId }),
      },
      select: SELECT_ORDENES,
    });
    if (despues) {
      const codigo = s.recepcionRolloId ? idRollo(s.recepcionRolloId) : idRolloSinOc(s.rolloSinOcId);
      errores.push(`El rollo ${codigo} ya se usó después en la orden ${codigoOrden(despues)}.`);
    }
  }
  if (errores.length) return errores;
  await tx.salidaRollo.updateMany({
    where: { ordenCorteId, ordenTrabajoId: { not: null } },
    data: { ordenCorteId: null, ...datosCierre({ abierto: true }) },
  });
  await tx.salidaRollo.deleteMany({ where: { ordenCorteId } });
  return errores;
}

/**
 * Rollo escaneado en Extendido de una orden de trabajo: sale de bodega para esa orden (queda en corte
 * con los metros que tenía) aunque todavía no haya hoja de corte. rollo: { tipo, id }.
 * -> { ok, codigo } o { ok: false, error }
 */
export async function sacarRolloParaTrabajo({ ordenTrabajoId, rollo, usuarioId, autorizacion = null }) {
  const codigo = codigoRollo(rollo.tipo, rollo.id);
  return prisma.$transaction(async (tx) => {
    await bloquearRollos(tx, [rollo]);
    const ya = await tx.salidaRollo.findFirst({ where: { ordenTrabajoId, ...dondeRollo(rollo.tipo, rollo.id) }, select: { id: true } });
    if (ya) return { ok: false, error: `${codigo} ya está anotado en esta orden de trabajo` };
    const { errores, pasos } = await planearSalidas(tx, null, [{ tipo: rollo.tipo, id: rollo.id }]);
    if (errores.length) return { ok: false, error: errores.join(' ') };
    // La tela del rollo debe ser una de las de la ficha; si no, solo entra con la autorización del
    // administrador de cortes (nombre y cédula).
    const revision = await revisarTelaRollo(tx, ordenTrabajoId, rollo);
    if (revision.fuera && !autorizacion) {
      return {
        ok: false,
        fueraDeOrden: true,
        codigo,
        tela: revision.tela,
        color: revision.color,
        telasOrden: revision.telasOrden,
        error: `${codigo} es ${revision.tela}${revision.color ? ` ${revision.color}` : ''}, que no es una tela de esta orden de trabajo. Solo el administrador de cortes lo puede autorizar.`,
      };
    }
    const p = pasos[0];
    await tx.salidaRollo.create({
      data: {
        ...dondeRollo(rollo.tipo, rollo.id),
        ordenTrabajoId,
        ordenCorteId: null,
        metrosAntes: p.metrosAntes,
        sacadoPorId: usuarioId,
        ...(revision.fuera
          ? { fueraDeOrden: true, autorizaNombre: autorizacion.nombre, autorizaCedula: autorizacion.cedula, autorizaMotivo: autorizacion.motivo || null }
          : {}),
      },
    });
    const registrado = await registrarSiFalta(tx, rollo, usuarioId);
    return { ok: true, codigo, autorizado: revision.fuera, registrado };
  });
}

const normal = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ').toUpperCase();

/** Telas de la ficha de una orden de trabajo: [{ tela, color }] (solo las que tienen nombre). */
async function telasDeOrden(db, ordenTrabajoId) {
  const ot = await db.ordenTrabajo.findUnique({ where: { id: ordenTrabajoId }, select: { telas: true } });
  return (Array.isArray(ot?.telas) ? ot.telas : [])
    .map((t) => ({ tela: String(t?.tela ?? '').trim(), color: String(t?.color ?? '').trim() }))
    .filter((t) => t.tela);
}

/**
 * ¿La tela (y el color) del rollo es una de las de la ficha? Coincide por nombre exacto (sin importar
 * mayúsculas ni tildes); si la ficha y el rollo dicen color, el color también debe ser el mismo.
 * Si la ficha no tiene telas escritas, no hay contra qué comparar y se deja pasar.
 */
export function telaEnOrden(telasOrden, { tela, color }) {
  if (!telasOrden.length) return true;
  return telasOrden.some((t) => normal(t.tela) === normal(tela) && (!t.color || !color || normal(t.color) === normal(color)));
}

/** Tela de un rollo (de pedido o sin OC): { tela, color } o null si no existe. */
async function telaDeRollo(db, rollo) {
  const t =
    rollo.tipo === 'R'
      ? (await db.recepcionRollo.findUnique({ where: { id: rollo.id }, select: { detalle: { select: { ordenDetalle: { select: { tela: { select: { referencia: true, color: true } } } } } } } }))?.detalle
          ?.ordenDetalle?.tela
      : (await db.rolloSinOc.findUnique({ where: { id: rollo.id }, select: { tela: { select: { referencia: true, color: true } } } }))?.tela;
  return t ? { tela: t.referencia, color: t.color ?? '' } : null;
}

/** Revisa si un rollo es de una tela que no está en la ficha: { fuera, tela, color, telasOrden }. */
async function revisarTelaRollo(db, ordenTrabajoId, rollo) {
  const [telasOrden, tela] = await Promise.all([telasDeOrden(db, ordenTrabajoId), telaDeRollo(db, rollo)]);
  if (!tela) return { fuera: false, telasOrden };
  return { fuera: !telaEnOrden(telasOrden, tela), ...tela, telasOrden };
}

/**
 * Rollos de la hoja de cierre de una orden de trabajo que no son de una tela de su ficha y que no
 * pasaron por Extendido (allá es donde el administrador autoriza). Devuelve los errores (texto).
 */
export async function rollosFueraDeOrden(ordenTrabajoId, rollos, db = prisma) {
  const telasOrden = await telasDeOrden(db, ordenTrabajoId);
  if (!telasOrden.length || !rollos.length) return [];
  const salidas = await db.salidaRollo.findMany({ where: { ordenTrabajoId }, select: { recepcionRolloId: true, rolloSinOcId: true } });
  const ya = new Set(salidas.map(claveSalida));
  const errores = [];
  for (const r of rollos) {
    if (ya.has(claveRollo(r.tipo, r.id))) continue;
    const tela = await telaDeRollo(db, r);
    if (tela && !telaEnOrden(telasOrden, tela)) {
      errores.push(
        `El rollo ${codigoRollo(r.tipo, r.id)} es ${tela.tela}${tela.color ? ` ${tela.color}` : ''}, que no es una tela de esta orden de trabajo: escanéenlo en Extendido para que el administrador de cortes lo autorice.`,
      );
    }
  }
  return errores;
}

/**
 * Quita un rollo escaneado por error en Extendido (mientras no esté en la hoja de corte): vuelve a
 * bodega como estaba.
 */
export async function devolverRolloDeTrabajo({ ordenTrabajoId, salidaId }) {
  const s = await prisma.salidaRollo.findUnique({ where: { id: salidaId }, select: { ordenTrabajoId: true, ordenCorteId: true, cerradoEn: true } });
  if (!s || s.ordenTrabajoId !== ordenTrabajoId) return { ok: false, error: 'Ese rollo no está en esta orden de trabajo' };
  if (s.ordenCorteId) return { ok: false, error: 'Ese rollo ya está en la hoja de corte: quítalo desde la hoja' };
  if (s.cerradoEn) return { ok: false, error: 'De ese rollo ya se anotó lo usado' };
  await prisma.salidaRollo.delete({ where: { id: salidaId } });
  return { ok: true };
}

/** Rollos que salieron para una orden de trabajo y todavía no están en su hoja de corte: [{ tipo, id }]. */
export async function rollosSinHoja(ordenTrabajoId, db = prisma) {
  const filas = await db.salidaRollo.findMany({
    where: { ordenTrabajoId, ordenCorteId: null },
    orderBy: { id: 'asc' },
    select: { recepcionRolloId: true, rolloSinOcId: true },
  });
  return filas.map((s) => (s.recepcionRolloId ? { tipo: 'R', id: s.recepcionRolloId } : { tipo: 'SOC', id: s.rolloSinOcId }));
}

const SELECT_SALIDA = {
  id: true,
  metrosAntes: true,
  sacadoEn: true,
  gastoTodo: true,
  metrosUsados: true,
  metrosQuedan: true,
  cerradoEn: true,
  fueraDeOrden: true,
  autorizaNombre: true,
  autorizaCedula: true,
  autorizaMotivo: true,
  sacadoPor: { select: { nombre: true } },
  cerradoPor: { select: { nombre: true } },
  ordenCorte: { select: { id: true, op: true, referencia: true } },
  ordenTrabajo: { select: { id: true, op: true, referencia: true } },
  recepcionRollo: { select: SELECT_ROLLO_PEDIDO },
  rolloSinOc: { select: SELECT_ROLLO_SIN_OC },
};

function datosSalida(s) {
  const rollo = s.recepcionRollo ? datosRollo('R', s.recepcionRollo) : datosRollo('SOC', s.rolloSinOc);
  return {
    id: s.id,
    rollo,
    orden: s.ordenCorte ? { id: s.ordenCorte.id, codigo: codigoOrden(s) } : null,
    enHoja: Boolean(s.ordenCorte),
    metrosAntes: num(s.metrosAntes),
    sacadoEn: s.sacadoEn.toISOString(),
    sacadoPor: s.sacadoPor.nombre,
    gastoTodo: s.gastoTodo,
    metrosUsados: num(s.metrosUsados),
    metrosQuedan: num(s.metrosQuedan),
    cerradoEn: s.cerradoEn?.toISOString() ?? null,
    cerradoPor: s.cerradoPor?.nombre ?? null,
    autorizacion: s.fueraDeOrden ? { nombre: s.autorizaNombre, cedula: s.autorizaCedula, motivo: s.autorizaMotivo ?? '' } : null,
  };
}

/** Todas las salidas de una orden de corte (abiertas y cerradas), en el orden en que salieron. */
export async function salidasDeOrden(ordenCorteId) {
  const filas = await prisma.salidaRollo.findMany({ where: { ordenCorteId }, orderBy: { id: 'asc' }, select: SELECT_SALIDA });
  return filas.map(datosSalida);
}

/** Rollos que salieron para una orden de trabajo (en Extendido o en su hoja), en el orden en que salieron. */
export async function salidasDeTrabajo(ordenTrabajoId) {
  const filas = await prisma.salidaRollo.findMany({ where: { ordenTrabajoId }, orderBy: { id: 'asc' }, select: SELECT_SALIDA });
  return filas.map(datosSalida);
}

/**
 * Cuántos rollos de hojas de corte siguen sin anotar cuánto se usó (para la alerta del menú). Los que
 * están en Extendido de una orden de trabajo sin hoja se cuentan en la orden de trabajo.
 */
export function contarPorCerrar() {
  return prisma.salidaRollo.count({ where: { cerradoEn: null, ordenCorteId: { not: null } } });
}
