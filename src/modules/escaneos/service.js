// Escáner (apartado "Telas → Escáner"), con la cámara del celular o con una pistola lectora.
// - QR de un rollo ("NB-ROLLO:<id>", o "NB-SOC:<id>" si se solicitó sin orden de compra):
//   la PRIMERA vez el rollo queda registrado en su tela
//   (tabla escaneos_rollo, con su pedido, fecha, hora y quién escaneó). Si se vuelve a
//   escanear, no se guarda nada: solo se muestra su información.
// - QR de la tela de un pedido ("NB-PED:<id>"), de una tela en su color ("NB-COLOR:<id>") o
//   antiguos: solo muestran información, no guardan nada.
import { prisma } from '@/lib/prisma';
import { leerCodigoQr, codigoQrRollo, codigoQrSinOc, slugTipo, calcularPago, redondear } from '@/lib/reglas';
import { registrarMovimiento, descontarRolloDelSaldo, devolverRolloAlSaldo } from '@/modules/movimientos-tela/service';
import { refConColor, deFechaDB, idRollo, idRolloSinOc } from '@/lib/formato';

/** Últimos rollos registrados, para revisar y quitar errores. */
export async function ultimosEscaneos(limite = 30) {
  const escaneos = await prisma.escaneoRollo.findMany({
    where: { OR: [{ recepcionRolloId: { not: null } }, { rolloSinOcId: { not: null } }] },
    orderBy: { id: 'desc' },
    take: limite,
    select: {
      id: true,
      escaneadoEn: true,
      usuario: { select: { nombre: true } },
      tela: { select: { referencia: true, nombre: true, color: true } },
      ordenDetalle: { select: { orden: { select: { numero: true } } } },
      rollo: { select: { id: true, numero: true, metraje: true } },
      rolloSinOc: { select: { id: true, metraje: true } },
    },
  });
  return escaneos.map((e) => ({
    id: e.id,
    fecha: e.escaneadoEn.toISOString(),
    referencia: refConColor(e.tela.referencia, e.tela.color),
    nombre: e.tela.nombre,
    numero: e.ordenDetalle?.orden.numero ?? null,
    rollo: e.rollo
      ? { codigo: idRollo(e.rollo.id), numero: e.rollo.numero, metraje: Number(e.rollo.metraje) }
      : e.rolloSinOc
        ? { codigo: idRolloSinOc(e.rolloSinOc.id), numero: null, metraje: e.rolloSinOc.metraje === null ? null : Number(e.rolloSinOc.metraje) }
        : null,
    usuario: e.usuario.nombre,
  }));
}

const datosTela = (t, linea = null) => ({
  referencia: t.referencia,
  color: t.color,
  nombre: t.nombre,
  fotoUrl: t.fotoUrl,
  composicion: linea?.composicion ?? null,
  ancho: linea?.ancho == null ? null : Number(linea.ancho),
});

/** Información de una tela dentro de un pedido (para mostrar al escanear su QR). */
export async function infoTelaPedido(ordenDetalleId) {
  const d = await prisma.ordenCompraDetalle.findUnique({
    where: { id: ordenDetalleId },
    select: {
      id: true,
      metraje: true,
      precioUnitario: true,
      composicion: true,
      ancho: true,
      tela: { select: { id: true, referencia: true, nombre: true, color: true, fotoUrl: true } },
      recepcion: {
        select: {
          resultado: true,
          motivoDevolucion: true,
          justificacionParcial: true,
          _count: { select: { rollos: { where: { devuelto: true } } } },
          rollos: { where: { devuelto: false }, orderBy: { numero: 'asc' }, select: { numero: true, metraje: true } },
        },
      },
      orden: {
        select: {
          id: true,
          numero: true,
          fecha: true,
          estado: true,
          proveedor: { select: { nombre: true } },
          recepcion: { select: { fechaLlegada: true, verificador: { select: { nombre: true } } } },
        },
      },
      _count: { select: { escaneos: { where: { recepcionRolloId: { not: null } } } } },
    },
  });
  if (!d) return null;
  const rollos = d.recepcion?.rollos.map((r) => Number(r.metraje)) ?? [];
  const { porLinea } = calcularPago(d.orden.estado, [{ subtotal: 0, resultado: d.recepcion?.resultado ?? null }]);
  return {
    telaId: d.tela.id,
    ordenDetalleId: d.id,
    tela: datosTela(d.tela, d),
    pedido: {
      id: d.orden.id,
      numero: d.orden.numero,
      proveedor: d.orden.proveedor.nombre,
      fechaCompra: deFechaDB(d.orden.fecha),
      fechaEntrada: ['RECIBIDA', 'RECIBIDA_PARCIAL'].includes(d.orden.estado) && d.orden.recepcion ? deFechaDB(d.orden.recepcion.fechaLlegada) : null,
      estado: d.orden.estado,
      metrajePedido: Number(d.metraje),
      precioUnitario: Number(d.precioUnitario),
    },
    llegada: d.orden.recepcion
      ? {
          fecha: deFechaDB(d.orden.recepcion.fechaLlegada),
          verificador: d.orden.recepcion.verificador?.nombre ?? null,
          resultado: d.recepcion?.resultado ?? null,
          motivo: d.recepcion?.motivoDevolucion ?? null,
          seQueda: porLinea[0],
          parcial:
            d.recepcion?.resultado === 'ACEPTADA' &&
            (d.recepcion._count.rollos > 0 || Boolean(d.recepcion.justificacionParcial)),
          rollos: rollos.length,
          metros: redondear(rollos.reduce((s, m) => s + m, 0)),
        }
      : null,
    escaneos: d._count.escaneos,
  };
}

/** Información de una tela en su color: la tela y su último pedido (si tiene). */
export async function infoTelaColor(telaId) {
  const [ultimaLinea, escaneos] = await Promise.all([
    prisma.ordenCompraDetalle.findFirst({ where: { telaId }, orderBy: { id: 'desc' }, select: { id: true } }),
    prisma.escaneoRollo.count({ where: { telaId, OR: [{ recepcionRolloId: { not: null } }, { rolloSinOcId: { not: null } }] } }),
  ]);
  if (ultimaLinea) {
    const info = await infoTelaPedido(ultimaLinea.id);
    return { ...info, pedidoEsUltimo: true, escaneos };
  }
  const tela = await prisma.tela.findUnique({
    where: { id: telaId },
    select: { id: true, referencia: true, nombre: true, color: true, fotoUrl: true },
  });
  return { telaId, tela: datosTela(tela), pedido: null, llegada: null, sinLlegada: true, escaneos };
}

/** Información de un rollo: la de su tela en el pedido, más el número, metraje y registro. */
async function infoRollo(rolloId) {
  const rollo = await prisma.recepcionRollo.findUnique({
    where: { id: rolloId },
    select: {
      id: true,
      numero: true,
      metraje: true,
      devuelto: true,
      detalle: {
        select: {
          ordenDetalleId: true,
          ordenDetalle: { select: { telaId: true } },
          _count: { select: { rollos: true } },
          rollos: { where: { devuelto: true }, select: { id: true } },
        },
      },
      registro: { select: { escaneadoEn: true, usuario: { select: { nombre: true } } } },
      salidas: { orderBy: { id: 'desc' }, select: SELECT_SALIDA_CON_OP },
    },
  });
  if (!rollo) return null;
  const info = await infoTelaPedido(rollo.detalle.ordenDetalleId);
  return {
    ...info,
    rollo: {
      id: rollo.id,
      codigo: idRollo(rollo.id),
      numero: rollo.numero,
      total: rollo.detalle._count.rollos,
      devueltos: rollo.detalle.rollos.length,
      metraje: Number(rollo.metraje),
      devuelto: rollo.devuelto,
      registradoEn: rollo.registro?.escaneadoEn.toISOString() ?? null,
      registradoPor: rollo.registro?.usuario.nombre ?? null,
      ...estadoEnBodega(rollo),
      ops: opsDe(rollo),
    },
  };
}

/** Información de un rollo solicitado sin orden de compra. */
async function infoSinOc(rolloSinOcId) {
  const r = await prisma.rolloSinOc.findUnique({
    where: { id: rolloSinOcId },
    select: {
      id: true,
      metraje: true,
      observacion: true,
      solicitadoEn: true,
      solicitadoPor: { select: { nombre: true } },
      tela: { select: { id: true, referencia: true, nombre: true, color: true, fotoUrl: true } },
      registro: { select: { escaneadoEn: true, usuario: { select: { nombre: true } } } },
      salidas: { orderBy: { id: 'desc' }, select: SELECT_SALIDA_CON_OP },
    },
  });
  if (!r) return null;
  const escaneos = await prisma.escaneoRollo.count({
    where: { telaId: r.tela.id, OR: [{ recepcionRolloId: { not: null } }, { rolloSinOcId: { not: null } }] },
  });
  return {
    telaId: r.tela.id,
    tela: datosTela(r.tela),
    pedido: null,
    llegada: null,
    escaneos,
    sinOc: {
      solicitadoEn: r.solicitadoEn.toISOString(),
      solicitadoPor: r.solicitadoPor.nombre,
      observacion: r.observacion,
    },
    rollo: {
      id: r.id,
      codigo: idRolloSinOc(r.id),
      numero: null,
      total: null,
      metraje: r.metraje === null ? null : Number(r.metraje),
      registradoEn: r.registro?.escaneadoEn.toISOString() ?? null,
      registradoPor: r.registro?.usuario.nombre ?? null,
      ...estadoEnBodega(r),
      ops: opsDe(r),
    },
  };
}

/**
 * Procesa un escaneo. Solo el QR de un rollo guarda algo (la primera vez); los demás QR solo
 * traen la información. Devuelve { ok, registrado, info }:
 *  registrado = true  -> el rollo se acaba de registrar
 *  registrado = false -> el rollo ya estaba registrado (no se guardó nada)
 *  registrado = null  -> QR de consulta (no se guarda nada)
 */
export async function registrarEscaneo(usuarioId, codigo, { soloConsulta = false } = {}) {
  const texto = String(codigo ?? '').trim().slice(0, 300);
  const leido = leerCodigoQr(texto);
  if (!leido) return { ok: false, error: 'No se leyó ningún código' };

  // QR de un rollo: se registra una sola vez.
  if (leido.rolloId) {
    const info = await infoRollo(leido.rolloId);
    if (!info) return { ok: false, error: `Código incorrecto: "${texto}" no corresponde a ningún rollo. No se registró nada.` };
    if (info.rollo.devuelto) return { ok: false, error: `El rollo ${info.rollo.codigo} se devolvió al proveedor: no entra al inventario` };
    if (info.rollo.registradoEn) return { ok: true, registrado: false, info };
    if (soloConsulta) return { ok: true, registrado: null, info };
    try {
      await prisma.escaneoRollo.create({
        data: {
          telaId: info.telaId,
          ordenDetalleId: info.ordenDetalleId,
          recepcionRolloId: info.rollo.id,
          usuarioId,
          codigo: texto,
        },
      });
    } catch (error) {
      // Otro equipo lo registró al mismo tiempo: ya está registrado.
      if (error?.code === 'P2002') return { ok: true, registrado: false, info: await infoRollo(leido.rolloId) };
      throw error;
    }
    return { ok: true, registrado: true, info: await infoRollo(leido.rolloId) };
  }

  // QR de un rollo solicitado sin orden de compra: también se registra una sola vez.
  if (leido.rolloSinOcId) {
    const info = await infoSinOc(leido.rolloSinOcId);
    if (!info) return { ok: false, error: `Código incorrecto: "${texto}" no corresponde a ningún rollo. No se registró nada.` };
    if (info.rollo.registradoEn) return { ok: true, registrado: false, info };
    if (soloConsulta) return { ok: true, registrado: null, info };
    try {
      await prisma.$transaction(async (tx) => {
        await tx.escaneoRollo.create({
          data: { telaId: info.telaId, rolloSinOcId: info.rollo.id, usuarioId, codigo: texto },
        });
        await descontarRolloDelSaldo({ telaId: info.telaId, rolloSinOcId: info.rollo.id, metraje: info.rollo.metraje }, usuarioId, tx);
      });
    } catch (error) {
      if (error?.code === 'P2002') return { ok: true, registrado: false, info: await infoSinOc(leido.rolloSinOcId) };
      throw error;
    }
    return { ok: true, registrado: true, info: await infoSinOc(leido.rolloSinOcId) };
  }

  // QR de la tela de un pedido: solo información.
  if (leido.ordenDetalleId) {
    const info = await infoTelaPedido(leido.ordenDetalleId);
    if (!info) return { ok: false, error: `Código incorrecto: "${texto}" no corresponde a ningún pedido. No se registró nada.` };
    return { ok: true, registrado: null, info };
  }

  // QR de una tela en su color: solo información (la tela y su último pedido).
  if (leido.telaId) {
    const existe = await prisma.tela.findUnique({ where: { id: leido.telaId }, select: { id: true } });
    if (!existe) return { ok: false, error: `Código incorrecto: "${texto}" no es de ningún rollo ni de ninguna tela registrada. No se registró nada.` };
    return { ok: true, registrado: null, info: await infoTelaColor(existe.id) };
  }

  // QR antiguo de la tela (por nombre) o referencia escrita a mano: solo información.
  const telas = await prisma.tela.findMany({
    orderBy: [{ activa: 'desc' }, { referencia: 'asc' }, { color: 'asc' }],
    select: { id: true, referencia: true, nombre: true },
  });
  const tela = leido.tipo
    ? telas.find((t) => slugTipo(t.nombre) === leido.tipo)
    : telas.find((t) => t.referencia === leido.referencia);
  if (!tela) return { ok: false, error: `Código incorrecto: "${texto}" no es de ningún rollo ni de ninguna tela registrada. No se registró nada.` };
  return { ok: true, registrado: null, info: await infoTelaColor(tela.id) };
}

/**
 * Rollo que Corte saca de bodega sin que nadie lo hubiera registrado: queda registrado en ese momento, para
 * que lo que sobre aparezca en el inventario. Si ya estaba registrado no hace nada. Va dentro de la
 * transacción que saca el rollo. rollo: { tipo: 'R' | 'SOC', id } -> true si se acaba de registrar.
 */
export async function registrarSiFalta(tx, rollo, usuarioId) {
  let datos;
  let sinOc = null;
  if (rollo.tipo === 'R') {
    const r = await tx.recepcionRollo.findUnique({
      where: { id: rollo.id },
      select: { registro: { select: { id: true } }, detalle: { select: { ordenDetalleId: true, ordenDetalle: { select: { telaId: true } } } } },
    });
    if (!r || r.registro) return false;
    datos = { telaId: r.detalle.ordenDetalle.telaId, ordenDetalleId: r.detalle.ordenDetalleId, recepcionRolloId: rollo.id, codigo: codigoQrRollo(rollo.id) };
  } else {
    sinOc = await tx.rolloSinOc.findUnique({ where: { id: rollo.id }, select: { telaId: true, metraje: true, registro: { select: { id: true } } } });
    if (!sinOc || sinOc.registro) return false;
    datos = { telaId: sinOc.telaId, rolloSinOcId: rollo.id, codigo: codigoQrSinOc(rollo.id) };
  }
  // Si otro equipo lo registra al mismo tiempo, queda un solo registro.
  const { count } = await tx.escaneoRollo.createMany({ data: [{ ...datos, usuarioId }], skipDuplicates: true });
  if (!count) return false;
  // Igual que en el escáner: los metros de un rollo sin OC salen del saldo sin QR (ya se cuentan con el rollo).
  if (sinOc) {
    const metraje = sinOc.metraje === null ? null : Number(sinOc.metraje);
    await descontarRolloDelSaldo({ telaId: sinOc.telaId, rolloSinOcId: rollo.id, metraje }, usuarioId, tx);
  }
  return true;
}

/** Quita el registro de un rollo hecho por error (el rollo vuelve a quedar sin registrar). */
export async function quitarEscaneo(escaneoId) {
  return prisma.$transaction(async (tx) => {
    const escaneo = await tx.escaneoRollo.findUnique({
      where: { id: escaneoId },
      select: { rolloSinOc: { select: { id: true, _count: { select: { salidas: true } } } } },
    });
    if (!escaneo) return { ok: false, error: 'No se pudo quitar ese registro' };
    await tx.escaneoRollo.deleteMany({ where: { id: escaneoId } });
    // Si ya se usó en corte no se devuelve: esos metros ya no están completos.
    if (escaneo.rolloSinOc && !escaneo.rolloSinOc._count.salidas) await devolverRolloAlSaldo(escaneo.rolloSinOc.id, tx);
    return { ok: true };
  });
}

/**
 * Rollos registrados de unas telas (los más recientes primero), con ID, metraje y pedido donde
 * llegó (o "QR solicitado sin OC").
 */
export async function rollosRegistrados(telaIds, limite = 300) {
  if (!telaIds.length) return [];
  const registros = await prisma.escaneoRollo.findMany({
    where: { telaId: { in: telaIds }, OR: [{ recepcionRolloId: { not: null } }, { rolloSinOcId: { not: null } }] },
    orderBy: { id: 'desc' },
    take: limite,
    select: {
      id: true,
      escaneadoEn: true,
      usuario: { select: { nombre: true } },
      tela: { select: { id: true, referencia: true, color: true } },
      ordenDetalle: { select: { orden: { select: { id: true, numero: true } } } },
      rollo: {
        select: {
          id: true,
          numero: true,
          metraje: true,
          ubicacion: true,
          detalle: { select: { _count: { select: { rollos: true } } } },
          salidas: { orderBy: { id: 'desc' }, select: SELECT_SALIDA_CON_OP },
        },
      },
      rolloSinOc: { select: { id: true, metraje: true, ubicacion: true, salidas: { orderBy: { id: 'desc' }, select: SELECT_SALIDA_CON_OP } } },
    },
  });
  return registros.map((e) => ({
    ...estadoEnBodega(e.rollo ?? e.rolloSinOc),
    ops: opsDe(e.rollo ?? e.rolloSinOc),
    id: e.id,
    codigo: e.rollo ? idRollo(e.rollo.id) : idRolloSinOc(e.rolloSinOc.id),
    rolloId: e.rollo?.id ?? null, // para su QR (NB-ROLLO:<id>)
    rolloSinOcId: e.rolloSinOc?.id ?? null, // para su QR (NB-SOC:<id>)
    sinOc: !e.rollo,
    telaId: e.tela.id,
    referencia: e.tela.referencia,
    color: e.tela.color,
    rollo: e.rollo?.numero ?? null,
    totalRollos: e.rollo?.detalle._count.rollos ?? null,
    metraje: e.rollo ? Number(e.rollo.metraje) : e.rolloSinOc.metraje === null ? null : Number(e.rolloSinOc.metraje),
    ordenId: e.ordenDetalle?.orden.id ?? null,
    numero: e.ordenDetalle?.orden.numero ?? null,
    ubicacion: (e.rollo ?? e.rolloSinOc).ubicacion ?? null,
    fecha: e.escaneadoEn.toISOString(),
    usuario: e.usuario.nombre,
  }));
}

// Última salida a corte de un rollo (salidas_rollo): de ahí salen su saldo y si está en bodega.
const SELECT_ULTIMA_SALIDA = { cerradoEn: true, metrosAntes: true, metrosQuedan: true };
// Salidas con la OP de su hoja de corte (o de la orden de trabajo en cuyo Extendido se escaneó).
const SELECT_SALIDA_CON_OP = { ...SELECT_ULTIMA_SALIDA, ordenCorte: { select: { op: true } }, ordenTrabajo: { select: { op: true } } };

/** OP en que se usó el rollo (de la primera a la última, sin repetir). salidas: la más reciente primero. */
function opsDe(r) {
  const ops = (r.salidas ?? []).map((s) => s.ordenCorte?.op ?? s.ordenTrabajo?.op).filter(Boolean).reverse();
  return [...new Set(ops)];
}

/** Estado del rollo en bodega: "bodega", "corte" (salió y falta cerrarlo) o "agotado", con su saldo en metros. */
function estadoEnBodega(r) {
  const metraje = r.metraje === null ? null : Number(r.metraje);
  const s = r.salidas?.[0];
  if (!s) return { estado: 'bodega', saldo: metraje };
  if (!s.cerradoEn) return { estado: 'corte', saldo: s.metrosAntes === null ? null : Number(s.metrosAntes) };
  const saldo = Number(s.metrosQuedan ?? 0);
  return { estado: saldo > 0 ? 'bodega' : 'agotado', saldo };
}

/**
 * Crea rollos con QR solicitado sin orden de compra, cada uno con su metraje (opcional). Devuelve sus ids.
 * esNueva: la tela no estaba en el saldo sin QR; entra ahí y, al escanear cada rollo, sale de ahí.
 */
export async function solicitarRollosSinOc(telaId, usuarioId, { cantidad, metrajes = [], observacion, esNueva = false }) {
  const tela = await prisma.tela.findUnique({ where: { id: telaId }, select: { id: true } });
  if (!tela) return { ok: false, error: 'La tela no existe' };
  const creados = await prisma.$transaction(async (tx) => {
    const lista = [];
    for (let i = 0; i < cantidad; i++) {
      lista.push(
        await tx.rolloSinOc.create({
          data: { telaId, metraje: metrajes[i] ?? null, observacion: observacion || null, solicitadoPorId: usuarioId },
          select: { id: true },
        }),
      );
    }
    const metros = redondear(metrajes.slice(0, cantidad).reduce((s, m) => s + (m ?? 0), 0));
    if (esNueva && metros > 0) {
      await registrarMovimiento({ telaId, tipo: 'ENTRADA', metros, rollos: cantidad, motivo: 'Tela nueva con QR sin OC' }, usuarioId, tx);
    }
    return lista;
  });
  return { ok: true, ids: creados.map((c) => c.id) };
}

/**
 * ID que recibirá el próximo rollo sin OC (para la vista previa de los stickers antes de solicitar).
 * Se lee de la secuencia de la tabla; si alguien solicita al mismo tiempo, el ID final puede cambiar.
 */
export async function siguienteIdRolloSinOc() {
  const [fila] = await prisma.$queryRaw`SELECT last_value, is_called FROM rollos_sin_oc_id_seq`;
  return Number(fila.last_value) + (fila.is_called ? 1 : 0);
}

/** Rollos solicitados sin orden de compra de una tela (los más recientes primero). */
export async function listarRollosSinOc(telaId) {
  const rollos = await prisma.rolloSinOc.findMany({
    where: { telaId },
    orderBy: { id: 'desc' },
    take: 200,
    select: {
      id: true,
      metraje: true,
      ubicacion: true,
      observacion: true,
      solicitadoEn: true,
      solicitadoPor: { select: { nombre: true } },
      registro: { select: { escaneadoEn: true } },
    },
  });
  return rollos.map((r) => ({
    id: r.id,
    codigo: idRolloSinOc(r.id),
    metraje: r.metraje === null ? null : Number(r.metraje),
    ubicacion: r.ubicacion,
    observacion: r.observacion,
    solicitadoEn: r.solicitadoEn.toISOString(),
    solicitadoPor: r.solicitadoPor.nombre,
    registradoEn: r.registro?.escaneadoEn.toISOString() ?? null,
  }));
}
