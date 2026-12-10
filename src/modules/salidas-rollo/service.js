// Salidas de rollos para corte. Solo este módulo escribe en la tabla "salidas_rollo" (las órdenes de
// corte solo leen las salidas de cada rollo con SALIDAS_PARA_SALDO de ./saldo.js).
// - Cada rollo que se escanea en el tendido de una orden de corte (Corte → Nueva orden) sale de bodega
//   para esa orden: queda una salida con los metros que tenía (metrosAntes).
// - En la misma orden se anota cuánto se usó de cada rollo, o que se gastó todo. El sistema calcula lo
//   que quedó: si sobró tela, el rollo vuelve a bodega con el mismo QR; si no, queda agotado.
//   Mientras no se anote, el rollo queda "en corte" (alerta en Corte).
// - Saldo de un rollo = metrosQuedan de su última salida cerrada, o su metraje si nunca ha salido.
import { prisma } from '@/lib/prisma';
import { idRollo, idRolloSinOc } from '@/lib/formato';
import { codigoOrdenCorte } from '@/lib/corte';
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
const codigoOrden = (s) => codigoOrdenCorte(s.ordenCorte.op, s.ordenCorte.referencia);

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
 * -> { errores: [], pasos: [] }
 */
async function planearSalidas(db, ordenCorteId, rollos, previos = []) {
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
        metrosAntes: true,
        metrosUsados: true,
        metrosQuedan: true,
        gastoTodo: true,
        cerradoEn: true,
        ordenCorte: { select: { op: true, referencia: true } },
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
    const propia = ordenCorteId ? lista.findLast((s) => s.ordenCorteId === ordenCorteId) : null;

    if (propia) {
      // Ya salió para esta orden: solo cambia lo que se anotó que se usó.
      const uso = calcularUso(num(propia.metrosAntes), r, `El rollo ${codigo}`);
      if (uso.error) errores.push(uso.error);
      else if (mismoUso(propia, uso)) continue;
      else if (propia.id !== ultima.id) {
        errores.push(`El rollo ${codigo} ya se usó después en la orden ${codigoOrden(ultima)}: no se puede cambiar lo que se usó en esta.`);
      } else pasos.push({ accion: 'actualizar', salidaId: propia.id, uso });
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
    const propia = lista.findLast((s) => s.ordenCorteId === ordenCorteId);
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
export async function revisarSalidasOrden({ ordenCorteId = null, rollos, previos = [] }) {
  const { errores } = await planearSalidas(prisma, ordenCorteId, rollos, previos);
  return errores;
}

/**
 * Guarda las salidas de los rollos de una orden de corte, dentro de la transacción que guarda la orden.
 * Bloquea los rollos (para que dos personas no los usen a la vez), los revisa otra vez y aplica los
 * cambios. Si algo no cuadra lanza ErrorSalidas y no se guarda nada.
 */
export async function guardarSalidasOrden(tx, { ordenCorteId, usuarioId, rollos, previos = [] }) {
  const todos = [...rollos, ...previos];
  const idsR = [...new Set(todos.filter((r) => r.tipo === 'R').map((r) => r.id))];
  const idsSoc = [...new Set(todos.filter((r) => r.tipo === 'SOC').map((r) => r.id))];
  if (idsR.length) await tx.$queryRaw`SELECT id FROM recepciones_rollos WHERE id = ANY(${idsR}) ORDER BY id FOR UPDATE`;
  if (idsSoc.length) await tx.$queryRaw`SELECT id FROM rollos_sin_oc WHERE id = ANY(${idsSoc}) ORDER BY id FOR UPDATE`;
  const { errores, pasos } = await planearSalidas(tx, ordenCorteId, rollos, previos);
  if (errores.length) throw new ErrorSalidas(errores);
  const ahora = new Date();
  for (const p of pasos) {
    if (p.accion === 'crear') {
      await tx.salidaRollo.create({
        data: {
          ...dondeRollo(p.rollo.tipo, p.rollo.id),
          ordenCorteId,
          metrosAntes: p.metrosAntes,
          sacadoPorId: usuarioId,
          ...datosCierre(p.uso, usuarioId, ahora),
        },
      });
    } else if (p.accion === 'actualizar') {
      await tx.salidaRollo.update({ where: { id: p.salidaId }, data: datosCierre(p.uso, usuarioId, ahora) });
    } else {
      await tx.salidaRollo.delete({ where: { id: p.salidaId } });
    }
  }
}

/**
 * Antes de eliminar una orden de corte: borra sus salidas para que los rollos vuelvan a como estaban.
 * No se puede si algún rollo se usó después en otra orden. -> errores (vacío si se pudo).
 */
export async function liberarSalidasOrden(tx, ordenCorteId) {
  const propias = await tx.salidaRollo.findMany({
    where: { ordenCorteId },
    select: { id: true, recepcionRolloId: true, rolloSinOcId: true },
  });
  const errores = [];
  for (const s of propias) {
    const despues = await tx.salidaRollo.findFirst({
      where: {
        id: { gt: s.id },
        ordenCorteId: { not: ordenCorteId },
        ...(s.recepcionRolloId ? { recepcionRolloId: s.recepcionRolloId } : { rolloSinOcId: s.rolloSinOcId }),
      },
      select: { ordenCorte: { select: { op: true, referencia: true } } },
    });
    if (despues) {
      const codigo = s.recepcionRolloId ? idRollo(s.recepcionRolloId) : idRolloSinOc(s.rolloSinOcId);
      errores.push(`El rollo ${codigo} ya se usó después en la orden ${codigoOrden(despues)}.`);
    }
  }
  if (!errores.length) await tx.salidaRollo.deleteMany({ where: { ordenCorteId } });
  return errores;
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
    orden: { id: s.ordenCorte.id, codigo: codigoOrden(s) },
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

/** Todas las salidas de una orden de corte (abiertas y cerradas), en el orden en que salieron. */
export async function salidasDeOrden(ordenCorteId) {
  const filas = await prisma.salidaRollo.findMany({ where: { ordenCorteId }, orderBy: { id: 'asc' }, select: SELECT_SALIDA });
  return filas.map(datosSalida);
}

/** Cuántos rollos siguen en corte sin anotar cuánto se usó (para la alerta del menú). */
export function contarPorCerrar() {
  return prisma.salidaRollo.count({ where: { cerradoEn: null } });
}
