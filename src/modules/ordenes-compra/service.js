// Lógica y acceso a datos de las órdenes de compra.
import { prisma } from '@/lib/prisma';
import { guardarImagen, eliminarImagen } from '@/lib/uploads';
import { aFechaDB, deFechaDB, ESTADOS_ORDEN, ESTADOS_FINALES, TRANSICIONES_MANUALES, MOTIVOS_DEVOLUCION, refConColor, formatoNumero, formatoMoneda } from '@/lib/formato';
import { calcularSubtotal, calcularPago, redondear, formatearNumeroOC, subtotalAPagar, metrosRollos, definirPedido, DECISIONES_TELA } from '@/lib/reglas';

export const POR_PAGINA = 20;

/** Último cambio de estado: cuándo, quién y por qué. */
const incluirMovimiento = {
  cambiosEstado: { orderBy: { id: 'desc' }, take: 1, include: { usuario: { select: { nombre: true } } } },
  recepcion: { select: { fechaLlegada: true, registradaEn: true } },
};

function aMovimiento(orden) {
  const c = orden.cambiosEstado?.[0];
  return {
    ultimoMovimiento: c
      ? { fecha: c.fecha.toISOString(), usuario: c.usuario.nombre, justificacion: c.justificacion, estado: c.estadoNuevo }
      : null,
    llegada: orden.recepcion
      ? { fecha: deFechaDB(orden.recepcion.fechaLlegada), registradaEn: orden.recepcion.registradaEn.toISOString() }
      : null,
  };
}

const incluirDetalle = {
  ...incluirMovimiento,
  proveedor: { select: { id: true, nombre: true, telefono: true, correo: true } },
  detalles: {
    orderBy: { id: 'asc' },
    include: {
      tela: { select: { id: true, referencia: true, nombre: true, color: true, fotoUrl: true } },
      recepcion: {
        select: {
          resultado: true,
          motivoDevolucion: true,
          detalleDevolucion: true,
          justificacionParcial: true,
          rollos: { select: { metraje: true, devuelto: true } },
        },
      },
    },
  },
};

/** Lo que se paga de una tela que ya llegó (null = el subtotal pedido, o aún no llega). */
function valorRecibido(orden, d) {
  if (!d.recepcion) return null;
  return subtotalAPagar({
    metraje: d.metraje,
    precio: d.precioUnitario,
    rollos: d.recepcion.rollos,
    parcial: Boolean(d.recepcion.justificacionParcial),
    definidoEn: orden.cambiosEstado?.[0]?.fecha,
  });
}

/**
 * Fecha en que debía llegar (la que se escribe al editar la orden). En los pedidos de antes esa columna
 * guardaba el día en que quedaron recibidos: si es ese mismo día no se muestra como fecha esperada.
 */
function fechaEsperada(orden) {
  const programada = orden.fechaProgramada ? deFechaDB(orden.fechaProgramada) : null;
  if (orden.estado === 'PENDIENTE') return programada;
  const definido = orden.cambiosEstado?.[0]?.fecha;
  const diasRecibido = [
    orden.recepcion && deFechaDB(orden.recepcion.fechaLlegada),
    definido && new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(definido),
  ];
  return diasRecibido.includes(programada) ? null : programada;
}

/** Convierte la orden de la BD a un objeto simple (sin Decimal ni Date). */
function aOrdenPlana(orden) {
  const lineas = orden.detalles.map((d) => ({
    subtotal: calcularSubtotal(d.metraje, d.precioUnitario),
    subtotalRecibido: valorRecibido(orden, d),
    resultado: d.recepcion?.resultado ?? null,
  }));
  const pago = calcularPago(orden.estado, lineas);
  return {
    valorAPagar: pago.valorAPagar,
    id: orden.id,
    numero: orden.numero,
    fecha: deFechaDB(orden.fecha),
    fechaEsperada: fechaEsperada(orden),
    estado: orden.estado,
    observaciones: orden.observaciones,
    valorTotal: Number(orden.valorTotal),
    proveedor: orden.proveedor,
    ...aMovimiento(orden),
    detalles: orden.detalles.map((d, i) => ({
      id: d.id,
      telaId: d.tela.id,
      referencia: refConColor(d.tela.referencia, d.tela.color),
      color: d.tela.color,
      nombre: d.tela.nombre,
      fotoUrl: d.tela.fotoUrl,
      metraje: Number(d.metraje),
      precioUnitario: Number(d.precioUnitario),
      composicion: d.composicion,
      ancho: d.ancho === null ? null : Number(d.ancho),
      subtotal: lineas[i].subtotal,
      // Resultado de la verificación de esta tela y si finalmente se recibe (null = por definir).
      resultado: lineas[i].resultado,
      motivoDevolucion: d.recepcion?.motivoDevolucion ?? null,
      detalleDevolucion: d.recepcion?.detalleDevolucion ?? null,
      justificacionParcial: d.recepcion?.justificacionParcial ?? null,
      ...(d.recepcion ? metrosRollos(d.recepcion.rollos) : {}),
      subtotalRecibido: lineas[i].subtotalRecibido,
      recibida: pago.porLinea[i],
    })),
  };
}

/** Convierte "desde/hasta" en un filtro de fechas de Prisma (o undefined). */
function rangoFechas(desde, hasta) {
  const inicio = aFechaDB(desde);
  const fin = aFechaDB(hasta);
  if (!inicio && !fin) return undefined;
  return { ...(inicio && { gte: inicio }), ...(fin && { lte: fin }) };
}

/** Búsqueda por referencia de tela, proveedor, fecha de la orden y/o fecha de llegada, paginada. */
export async function listarOrdenes({
  numero = '',
  referencia = '',
  desde = '',
  hasta = '',
  llegaDesde = '',
  llegaHasta = '',
  proveedorId = null,
  pagina = 1,
} = {}) {
  const where = {};
  if (numero.trim()) where.numero = { contains: numero.trim(), mode: 'insensitive' };
  const ref = referencia.trim();
  if (ref) {
    // Busca en la referencia o en el color de la tela.
    where.detalles = {
      some: {
        tela: {
          OR: [{ referencia: { contains: ref, mode: 'insensitive' } }, { color: { contains: ref, mode: 'insensitive' } }],
        },
      },
    };
  }
  const fecha = rangoFechas(desde, hasta);
  if (fecha) where.fecha = fecha;
  // El día en que llegó o, si aún no llega, el día en que debe llegar.
  const llegada = rangoFechas(llegaDesde, llegaHasta);
  if (llegada) where.OR = [{ recepcion: { is: { fechaLlegada: llegada } } }, { recepcion: { is: null }, fechaProgramada: llegada }];
  if (proveedorId) where.proveedorId = proveedorId;

  const [total, ordenes] = await prisma.$transaction([
    prisma.ordenCompra.count({ where }),
    prisma.ordenCompra.findMany({
      where,
      include: incluirDetalle,
      orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
      skip: (pagina - 1) * POR_PAGINA,
      take: POR_PAGINA,
    }),
  ]);

  return {
    total,
    pagina,
    paginas: Math.max(1, Math.ceil(total / POR_PAGINA)),
    ordenes: ordenes.map(aOrdenPlana),
  };
}

export async function obtenerOrden(id) {
  const orden = await prisma.ordenCompra.findUnique({ where: { id }, include: incluirDetalle });
  return orden ? aOrdenPlana(orden) : null;
}

/**
 * Crea la orden con sus telas. Si la tela (referencia + color) no existe, la crea.
 * Si viene foto para una tela existente, la actualiza.
 * @param datos  datos ya validados con ordenSchema
 * @param fotos  { [indiceLinea]: File }
 */
export async function crearOrden(datos, fotos) {
  const proveedor = await prisma.proveedor.findUnique({ where: { id: datos.proveedorId } });
  if (!proveedor || !proveedor.activo) {
    return { ok: false, errores: ['El proveedor no existe o está inactivo'] };
  }

  // Una tela se identifica por referencia + color.
  const clave = (referencia, color) => `${referencia}|${color ?? ''}`;
  const existentes = await prisma.tela.findMany({
    where: { referencia: { in: datos.lineas.map((l) => l.referencia) } },
  });
  const telasPorClave = new Map(existentes.map((t) => [clave(t.referencia, t.color), t]));
  // Nombre ya registrado de cada referencia (para crear un color nuevo de una tela que ya existe).
  const nombrePorRef = new Map(existentes.map((t) => [t.referencia, t.nombre]));

  const usadas = datos.lineas.map((l) => telasPorClave.get(clave(l.referencia, l.color))).filter(Boolean);
  const deshabilitadas = usadas.filter((t) => !t.activa).map((t) => refConColor(t.referencia, t.color));
  if (deshabilitadas.length) {
    return { ok: false, errores: [`Estas telas están deshabilitadas y no se pueden pedir: ${deshabilitadas.join(', ')}`] };
  }

  const errores = [];
  datos.lineas.forEach((linea, i) => {
    if (!telasPorClave.has(clave(linea.referencia, linea.color)) && !linea.nombre && !nombrePorRef.has(linea.referencia)) {
      errores.push(`Tela ${i + 1}: la referencia ${linea.referencia} es nueva, escribe el nombre de la tela`);
    }
  });
  if (errores.length) return { ok: false, errores };

  const fotosGuardadas = {};
  try {
    for (const [indice, archivo] of Object.entries(fotos)) {
      fotosGuardadas[indice] = await guardarImagen(archivo);
    }

    const orden = await prisma.$transaction(async (tx) => {
      const detalles = [];
      for (const [i, linea] of datos.lineas.entries()) {
        const fotoUrl = fotosGuardadas[i];
        let tela = telasPorClave.get(clave(linea.referencia, linea.color));
        if (!tela) {
          // Tela nueva (o color nuevo de una tela que ya existe: toma su nombre).
          tela = await tx.tela.create({
            data: {
              referencia: linea.referencia,
              nombre: nombrePorRef.get(linea.referencia) ?? linea.nombre,
              color: linea.color,
              fotoUrl: fotoUrl ?? null,
            },
          });
          telasPorClave.set(clave(tela.referencia, tela.color), tela);
        } else if (fotoUrl) {
          tela = await tx.tela.update({ where: { id: tela.id }, data: { fotoUrl } });
        }
        detalles.push({
          telaId: tela.id,
          metraje: linea.metraje,
          precioUnitario: linea.precioUnitario,
          composicion: linea.composicion,
          ancho: linea.ancho,
        });
      }

      // N° de OC: prefijo del proveedor + su siguiente consecutivo (ej.: FAT-0003).
      // Se bloquea el proveedor durante la transacción para que dos órdenes no tomen el mismo número.
      await tx.$queryRaw`SELECT id FROM proveedores WHERE id = ${datos.proveedorId} FOR UPDATE`;
      const ultima = await tx.ordenCompra.aggregate({
        where: { proveedorId: datos.proveedorId },
        _max: { consecutivo: true },
      });
      const consecutivo = (ultima._max.consecutivo ?? 0) + 1;

      return tx.ordenCompra.create({
        data: {
          numero: formatearNumeroOC(proveedor.prefijo, consecutivo),
          consecutivo,
          proveedorId: datos.proveedorId,
          fecha: aFechaDB(datos.fecha),
          // El día en que debe llegar se anota después, al editar la orden.
          fechaProgramada: null,
          observaciones: datos.observaciones || null,
          // Valor total = suma de (metraje × precio por metro). Se calcula aquí, no se confía en el navegador.
          valorTotal: redondear(datos.lineas.reduce((s, l) => s + calcularSubtotal(l.metraje, l.precioUnitario), 0)),
          detalles: { create: detalles },
        },
      });
    });

    return { ok: true, id: orden.id, numero: orden.numero };
  } catch (error) {
    // Si algo falla, no dejamos fotos huérfanas en disco.
    await Promise.all(Object.values(fotosGuardadas).map(eliminarImagen));
    throw error;
  }
}

/**
 * Corrige los datos pequeños de una orden que todavía no ha llegado (fecha de llegada, observaciones,
 * metros y precio) y deja en el historial qué cambió y quién lo hizo. El proveedor y las telas no cambian.
 * @param datos  datos ya validados con edicionSchema
 */
export async function editarOrden(id, datos, usuarioId) {
  return prisma.$transaction(async (tx) => {
    // Se bloquea la orden para que nadie la verifique o la anule mientras se corrige.
    await tx.$queryRaw`SELECT id FROM ordenes_compra WHERE id = ${id} FOR UPDATE`;
    const antes = await tx.ordenCompra.findUnique({
      where: { id },
      include: { recepcion: { select: { id: true } }, detalles: { orderBy: { id: 'asc' }, include: { tela: true } } },
    });
    if (!antes) return { ok: false, errores: ['La orden no existe'] };
    if (antes.estado !== 'PENDIENTE' || antes.recepcion) {
      return { ok: false, errores: ['Esta orden ya no está pendiente, así que no se puede editar.'] };
    }
    if (datos.fechaProgramada && datos.fechaProgramada < deFechaDB(antes.fecha)) {
      return { ok: false, errores: ['La fecha de llegada no puede ser anterior a la fecha de la orden'] };
    }
    const nuevas = new Map(datos.lineas.map((l) => [l.id, l]));
    if (nuevas.size !== antes.detalles.length || !antes.detalles.every((d) => nuevas.has(d.id))) {
      return { ok: false, errores: ['Las telas no coinciden con la orden. Recarga la página.'] };
    }

    const cambios = [];
    const anotar = (que, viejo, nuevo) => {
      if ((viejo ?? '') !== (nuevo ?? '')) cambios.push(`${que}: ${viejo || 'vacío'} → ${nuevo || 'vacío'}`);
    };
    anotar('Debe llegar', antes.fechaProgramada && deFechaDB(antes.fechaProgramada), datos.fechaProgramada);
    anotar('Observaciones', antes.observaciones, datos.observaciones);
    for (const d of antes.detalles) {
      const { metraje, precioUnitario } = nuevas.get(d.id);
      const nombre = refConColor(d.tela.referencia, d.tela.color);
      anotar(`${nombre}, metros`, `${formatoNumero(d.metraje)} m`, `${formatoNumero(metraje)} m`);
      anotar(`${nombre}, precio por metro`, formatoMoneda(d.precioUnitario), formatoMoneda(precioUnitario));
      await tx.ordenCompraDetalle.update({ where: { id: d.id }, data: { metraje, precioUnitario } });
    }
    if (!cambios.length) return { ok: false, errores: ['No has cambiado nada en la orden.'] };

    await tx.ordenCompra.update({
      where: { id },
      data: {
        fechaProgramada: aFechaDB(datos.fechaProgramada) ?? null,
        observaciones: datos.observaciones || null,
        valorTotal: redondear(datos.lineas.reduce((s, l) => s + calcularSubtotal(l.metraje, l.precioUnitario), 0)),
      },
    });
    await tx.edicionOrdenCompra.create({ data: { ordenCompraId: id, usuarioId, cambios: cambios.join('\n') } });
    return { ok: true };
  });
}

/**
 * Cambia el estado de la orden a mano y lo registra en el historial.
 * Solo se permiten las transiciones de TRANSICIONES_MANUALES y siempre con justificación:
 * - Pendiente -> Anulada.
 * - Pendiente por verificación -> Recibida o Devuelta. Para Recibida hay que decir qué pasó con cada
 *   tela (telas); si no todas se quedan completas, el pedido queda "Recibida parcialmente".
 * - Recibida, Devuelta y Anulada son permanentes.
 */
export async function cambiarEstadoOrden({ id, estado, justificacion, telas = {}, usuarioId, minimoJustificacion }) {
  return prisma.$transaction(async (tx) => {
    // Se bloquea la orden para que dos personas no la definan a la vez.
    await tx.$queryRaw`SELECT id FROM ordenes_compra WHERE id = ${id} FOR UPDATE`;
    const orden = await tx.ordenCompra.findUnique({
      where: { id },
      select: { estado: true, recepcion: { select: { detalles: { select: { resultado: true } } } } },
    });
    if (!orden) return { ok: false, error: 'La orden no existe' };

    const actual = ESTADOS_ORDEN[orden.estado];
    if (ESTADOS_FINALES.includes(orden.estado)) {
      return { ok: false, error: `Este pedido ya está "${actual}": su estado es permanente y no se puede cambiar.` };
    }
    const permitidos = TRANSICIONES_MANUALES[orden.estado] ?? [];
    if (!permitidos.includes(estado)) {
      const opciones = permitidos.map((e) => `"${ESTADOS_ORDEN[e]}"`).join(' o ');
      return { ok: false, error: `Un pedido "${actual}" solo puede pasar a ${opciones || 'ningún otro estado'}.` };
    }
    if (estado === 'RECIBIDA_PARCIAL') {
      const resultados = orden.recepcion?.detalles.map((d) => d.resultado) ?? [];
      if (!resultados.includes('ACEPTADA') || !resultados.includes('DEVUELTA')) {
        return {
          ok: false,
          error: 'Solo se puede recibir parcialmente si en la verificación hay telas aceptadas y telas devueltas.',
        };
      }
    }
    if (justificacion.length < minimoJustificacion) {
      return { ok: false, error: `Escribe una justificación de al menos ${minimoJustificacion} caracteres.` };
    }

    if (orden.estado === 'POR_VERIFICAR' && estado === 'RECIBIDA') {
      const definido = await definirTelas(tx, id, telas, justificacion);
      if (!definido.ok) return definido;
      estado = definido.estado;
      justificacion = `${justificacion}\n${definido.resumen}`;
    }

    await tx.ordenCompra.update({ where: { id }, data: { estado } });
    await tx.cambioEstadoOrden.create({
      data: { ordenCompraId: id, usuarioId, estadoAnterior: orden.estado, estadoNuevo: estado, justificacion },
    });
    return { ok: true };
  });
}

/**
 * Guarda qué pasó con cada tela de un pedido "Pendiente por verificación" que se recibe:
 * la que se queda entra con sus rollos y se paga; la devuelta y la que no llegó, no.
 * Devuelve el estado en que queda el pedido y un resumen para el historial.
 */
async function definirTelas(tx, ordenId, telas, justificacion) {
  const detalles = await tx.ordenCompraDetalle.findMany({
    where: { ordenCompraId: ordenId },
    orderBy: { id: 'asc' },
    select: {
      id: true,
      metraje: true,
      precioUnitario: true,
      tela: { select: { referencia: true, color: true } },
      recepcion: { include: { rollos: { include: { registro: { select: { id: true } }, _count: { select: { salidas: true } } } } } },
    },
  });
  const lineas = detalles.map((d) => ({
    metraje: Number(d.metraje),
    precio: Number(d.precioUnitario),
    resultado: d.recepcion?.resultado ?? null,
    justificacionParcial: d.recepcion?.justificacionParcial ?? null,
    rollos: (d.recepcion?.rollos ?? []).map((r) => ({ metraje: Number(r.metraje), devuelto: r.devuelto })),
  }));
  const decisiones = detalles.map((d) => telas[d.id]?.decision ?? '');
  const { lineas: resultado, completo, algunaSeQueda, estado } = definirPedido(lineas, decisiones);
  if (!completo) return { ok: false, error: 'Responde qué pasó con cada tela del pedido.' };
  if (!algunaSeQueda) return { ok: false, error: 'Ninguna tela se queda: escoge "Devuelta" en vez de "Recibida".' };

  // Primero se revisa todo y después se guarda, para no dejar unas telas cambiadas y otras no.
  const nombres = detalles.map((d) => refConColor(d.tela.referencia, d.tela.color));
  const motivos = detalles.map((d, i) => {
    if (decisiones[i] === 'SE_QUEDA') return null;
    if (decisiones[i] === 'NO_LLEGO') return 'NO_LLEGO';
    const anotado = d.recepcion?.motivoDevolucion;
    return telas[d.id].motivo ?? (anotado === 'NO_LLEGO' ? null : anotado) ?? null;
  });
  for (const [i, { recepcion: r }] of detalles.entries()) {
    const seQueda = decisiones[i] === 'SE_QUEDA';
    let error = null;
    if (!r) error = 'no tiene verificación de llegada. Recarga la página.';
    else if (seQueda && !r.rollos.length) error = 'no tiene rollos registrados, así que no se puede quedar.';
    else if (decisiones[i] === 'NO_LLEGO' && r.rollos.length) error = 'tiene rollos registrados en la llegada. Escoge si se queda o se devolvió.';
    else if (!seQueda && r.rollos.some((x) => x.registro || x._count.salidas)) {
      error = 'ya tiene rollos ingresados al inventario. Quítalos del inventario antes de marcarla.';
    } else if (!seQueda && !motivos[i]) error = 'escoge por qué se devolvió.';
    if (error) return { ok: false, error: `${nombres[i]}: ${error}` };
  }

  const resumen = [];
  for (const [i, { recepcion: r }] of detalles.entries()) {
    if (decisiones[i] === 'SE_QUEDA') {
      const estabaDevuelta = r.resultado === 'DEVUELTA';
      if (estabaDevuelta) {
        await tx.recepcionRollo.updateMany({ where: { recepcionDetalleId: r.id }, data: { devuelto: false, motivoDevolucion: null } });
      }
      await tx.recepcionDetalle.update({
        where: { id: r.id },
        data: {
          resultado: 'ACEPTADA',
          motivoDevolucion: null,
          detalleDevolucion: null,
          justificacionParcial: resultado[i].incompleta ? r.justificacionParcial || justificacion : null,
        },
      });
      // Lo que se había anotado al llegar queda en el historial, porque aquí se reemplaza.
      const antes = estabaDevuelta
        ? ` (al llegar: ${[MOTIVOS_DEVOLUCION[r.motivoDevolucion], r.detalleDevolucion].filter(Boolean).join(', ')})`
        : '';
      resumen.push(`${nombres[i]}: se queda, ${formatoNumero(resultado[i].metros)} m${antes}`);
    } else {
      await tx.recepcionRollo.updateMany({ where: { recepcionDetalleId: r.id }, data: { devuelto: true } });
      await tx.recepcionDetalle.update({
        where: { id: r.id },
        data: { resultado: 'DEVUELTA', motivoDevolucion: motivos[i], justificacionParcial: null },
      });
      const porQue = decisiones[i] === 'DEVUELTA' ? ` (${MOTIVOS_DEVOLUCION[motivos[i]].toLowerCase()})` : '';
      resumen.push(`${nombres[i]}: ${DECISIONES_TELA[decisiones[i]].toLowerCase()}${porQue}`);
    }
  }
  return { ok: true, estado, resumen: resumen.join('\n') };
}

/** Historial de cambios de estado de una orden (más reciente primero). */
export async function listarCambiosEstado(ordenCompraId) {
  const cambios = await prisma.cambioEstadoOrden.findMany({
    where: { ordenCompraId },
    orderBy: { id: 'desc' },
    include: { usuario: { select: { nombre: true } } },
  });
  return cambios.map((c) => ({
    id: c.id,
    fecha: c.fecha.toISOString(),
    usuario: c.usuario.nombre,
    estadoAnterior: c.estadoAnterior,
    estadoNuevo: c.estadoNuevo,
    justificacion: c.justificacion,
  }));
}

/** Correcciones hechas a una orden (más reciente primero). */
export async function listarEdiciones(ordenCompraId) {
  const ediciones = await prisma.edicionOrdenCompra.findMany({
    where: { ordenCompraId },
    orderBy: { id: 'desc' },
    include: { usuario: { select: { nombre: true } } },
  });
  return ediciones.map((e) => ({ id: e.id, fecha: e.fecha.toISOString(), usuario: e.usuario.nombre, cambios: e.cambios }));
}

/** Apartados de la página "Pedidos", en el orden en que se muestran. */
// Apartados de la sección Pedidos. (Los pedidos "Por verificar" no tienen apartado aquí;
// se ven en Órdenes de compra y en Recepción.)
export const SECCIONES_PEDIDOS = ['PENDIENTE', 'RECIBIDA', 'RECIBIDA_PARCIAL', 'DEVUELTA', 'ANULADA'];
export const PEDIDOS_POR_PAGINA = 24;

/** Cuántos pedidos hay en cada estado: { PENDIENTE: 3, RECIBIDA: 10, ... } */
export async function contarPedidosPorEstado() {
  const grupos = await prisma.ordenCompra.groupBy({ by: ['estado'], _count: { _all: true } });
  const conteo = Object.fromEntries(SECCIONES_PEDIDOS.map((e) => [e, 0]));
  for (const g of grupos) conteo[g.estado] = g._count._all;
  return conteo;
}

/** Pedidos de un estado (los más recientes primero), paginados. */
export async function listarPedidosDeEstado(estado, { pagina = 1 } = {}) {
  const ordenes = await prisma.ordenCompra.findMany({
    where: { estado },
    // Los pendientes con fecha de llegada van primero, del que llega antes al que llega después.
    orderBy: estado === 'PENDIENTE' ? [{ fechaProgramada: { sort: 'asc', nulls: 'last' } }, { id: 'desc' }] : { id: 'desc' },
    skip: (pagina - 1) * PEDIDOS_POR_PAGINA,
    take: PEDIDOS_POR_PAGINA,
    include: {
      ...incluirMovimiento,
      proveedor: { select: { nombre: true } },
      detalles: {
        orderBy: { id: 'asc' },
        select: {
          metraje: true,
          precioUnitario: true,
          tela: { select: { referencia: true, color: true, fotoUrl: true } },
          recepcion: { select: { resultado: true, justificacionParcial: true, rollos: { select: { metraje: true, devuelto: true } } } },
        },
      },
    },
  });
  return ordenes.map((o) => ({
    valorAPagar: calcularPago(
      o.estado,
      o.detalles.map((d) => ({
        subtotal: calcularSubtotal(d.metraje, d.precioUnitario),
        subtotalRecibido: valorRecibido(o, d),
        resultado: d.recepcion?.resultado ?? null,
      })),
    ).valorAPagar,
    id: o.id,
    numero: o.numero,
    proveedor: o.proveedor.nombre,
    fecha: deFechaDB(o.fecha),
    fechaEsperada: fechaEsperada(o),
    valorTotal: Number(o.valorTotal),
    telas: o.detalles.map((d) => ({
      referencia: refConColor(d.tela.referencia, d.tela.color),
      fotoUrl: d.tela.fotoUrl,
      metraje: Number(d.metraje),
      devuelta: o.estado === 'RECIBIDA_PARCIAL' && d.recepcion?.resultado === 'DEVUELTA',
    })),
    ...aMovimiento(o),
  }));
}

/**
 * Pedidos pendientes con fecha de llegada, de la más cercana a la más lejana (para el cuadro
 * "Próximas llegadas" de Pedidos).
 */
export async function listarProximasLlegadas({ cantidad = 6 } = {}) {
  const ordenes = await prisma.ordenCompra.findMany({
    where: { estado: 'PENDIENTE', fechaProgramada: { not: null } },
    orderBy: [{ fechaProgramada: 'asc' }, { id: 'asc' }],
    take: cantidad,
    select: {
      id: true,
      numero: true,
      fechaProgramada: true,
      proveedor: { select: { nombre: true } },
      detalles: { select: { metraje: true } },
    },
  });
  return ordenes.map((o) => ({
    id: o.id,
    numero: o.numero,
    proveedor: o.proveedor.nombre,
    fecha: deFechaDB(o.fechaProgramada),
    telas: o.detalles.length,
    metros: o.detalles.reduce((s, d) => s + Number(d.metraje), 0),
  }));
}
