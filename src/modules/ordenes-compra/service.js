// Lógica y acceso a datos de las órdenes de compra.
import { prisma } from '@/lib/prisma';
import { guardarImagen, eliminarImagen } from '@/lib/uploads';
import { aFechaDB, deFechaDB, ESTADOS_ORDEN, ESTADOS_FINALES, TRANSICIONES_MANUALES } from '@/lib/formato';
import { calcularSubtotal, calcularPago, redondear, formatearNumeroOC } from '@/lib/reglas';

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
      tela: { select: { id: true, referencia: true, nombre: true, fotoUrl: true } },
      recepcion: { select: { resultado: true, motivoDevolucion: true, detalleDevolucion: true } },
    },
  },
};

/** Convierte la orden de la BD a un objeto simple (sin Decimal ni Date). */
function aOrdenPlana(orden) {
  const lineas = orden.detalles.map((d) => ({
    subtotal: calcularSubtotal(d.metraje, d.precioUnitario),
    resultado: d.recepcion?.resultado ?? null,
  }));
  const pago = calcularPago(orden.estado, lineas);
  return {
    valorAPagar: pago.valorAPagar,
    id: orden.id,
    numero: orden.numero,
    fecha: deFechaDB(orden.fecha),
    fechaProgramada: orden.fechaProgramada ? deFechaDB(orden.fechaProgramada) : null,
    estado: orden.estado,
    observaciones: orden.observaciones,
    valorTotal: Number(orden.valorTotal),
    proveedor: orden.proveedor,
    ...aMovimiento(orden),
    detalles: orden.detalles.map((d, i) => ({
      id: d.id,
      telaId: d.tela.id,
      referencia: d.tela.referencia,
      nombre: d.tela.nombre,
      fotoUrl: d.tela.fotoUrl,
      metraje: Number(d.metraje),
      precioUnitario: Number(d.precioUnitario),
      subtotal: lineas[i].subtotal,
      // Resultado de la verificación de esta tela y si finalmente se recibe (null = por definir).
      resultado: lineas[i].resultado,
      motivoDevolucion: d.recepcion?.motivoDevolucion ?? null,
      detalleDevolucion: d.recepcion?.detalleDevolucion ?? null,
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

/** Búsqueda por referencia de tela, proveedor, fecha de la orden y/o fecha programada, paginada. */
export async function listarOrdenes({
  numero = '',
  referencia = '',
  desde = '',
  hasta = '',
  progDesde = '',
  progHasta = '',
  proveedorId = null,
  pagina = 1,
} = {}) {
  const where = {};
  if (numero.trim()) where.numero = { contains: numero.trim(), mode: 'insensitive' };
  const ref = referencia.trim();
  if (ref) {
    where.detalles = { some: { tela: { referencia: { contains: ref, mode: 'insensitive' } } } };
  }
  const fecha = rangoFechas(desde, hasta);
  if (fecha) where.fecha = fecha;
  const fechaProgramada = rangoFechas(progDesde, progHasta);
  if (fechaProgramada) where.fechaProgramada = fechaProgramada;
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
 * Crea la orden con sus telas. Si una referencia no existe, crea la tela.
 * Si viene foto para una tela existente, la actualiza.
 * @param datos  datos ya validados con ordenSchema
 * @param fotos  { [indiceLinea]: File }
 */
export async function crearOrden(datos, fotos) {
  const proveedor = await prisma.proveedor.findUnique({ where: { id: datos.proveedorId } });
  if (!proveedor || !proveedor.activo) {
    return { ok: false, errores: ['El proveedor no existe o está inactivo'] };
  }

  const existentes = await prisma.tela.findMany({
    where: { referencia: { in: datos.lineas.map((l) => l.referencia) } },
  });
  const telasPorRef = new Map(existentes.map((t) => [t.referencia, t]));

  const deshabilitadas = existentes.filter((t) => !t.activa).map((t) => t.referencia);
  if (deshabilitadas.length) {
    return { ok: false, errores: [`Estas telas están deshabilitadas y no se pueden pedir: ${deshabilitadas.join(', ')}`] };
  }

  const errores = [];
  datos.lineas.forEach((linea, i) => {
    if (!telasPorRef.has(linea.referencia) && !linea.nombre) {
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
        let tela = telasPorRef.get(linea.referencia);
        if (!tela) {
          tela = await tx.tela.create({
            data: { referencia: linea.referencia, nombre: linea.nombre, fotoUrl: fotoUrl ?? null },
          });
        } else if (fotoUrl) {
          tela = await tx.tela.update({ where: { id: tela.id }, data: { fotoUrl } });
        }
        detalles.push({
          telaId: tela.id,
          metraje: linea.metraje,
          precioUnitario: linea.precioUnitario,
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
          fechaProgramada: datos.fechaProgramada ? aFechaDB(datos.fechaProgramada) : null,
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
 * Cambia el estado de la orden a mano y lo registra en el historial.
 * Solo se permiten las transiciones de TRANSICIONES_MANUALES y siempre con justificación:
 * - Pendiente -> Anulada.
 * - Pendiente por verificación -> Recibida o Devuelta.
 * - Recibida, Devuelta y Anulada son permanentes.
 */
export async function cambiarEstadoOrden({ id, estado, justificacion, usuarioId, minimoJustificacion }) {
  return prisma.$transaction(async (tx) => {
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

    await tx.ordenCompra.update({ where: { id }, data: { estado } });
    await tx.cambioEstadoOrden.create({
      data: { ordenCompraId: id, usuarioId, estadoAnterior: orden.estado, estadoNuevo: estado, justificacion },
    });
    return { ok: true };
  });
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

/** Apartados de la página "Pedidos", en el orden en que se muestran. */
export const SECCIONES_PEDIDOS = ['PENDIENTE', 'POR_VERIFICAR', 'RECIBIDA', 'RECIBIDA_PARCIAL', 'DEVUELTA', 'ANULADA'];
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
    orderBy: { id: 'desc' },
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
          tela: { select: { referencia: true, fotoUrl: true } },
          recepcion: { select: { resultado: true } },
        },
      },
    },
  });
  return ordenes.map((o) => ({
    valorAPagar: calcularPago(
      o.estado,
      o.detalles.map((d) => ({ subtotal: calcularSubtotal(d.metraje, d.precioUnitario), resultado: d.recepcion?.resultado ?? null })),
    ).valorAPagar,
    id: o.id,
    numero: o.numero,
    proveedor: o.proveedor.nombre,
    fecha: deFechaDB(o.fecha),
    fechaProgramada: o.fechaProgramada ? deFechaDB(o.fechaProgramada) : null,
    valorTotal: Number(o.valorTotal),
    telas: o.detalles.map((d) => ({
      referencia: d.tela.referencia,
      fotoUrl: d.tela.fotoUrl,
      metraje: Number(d.metraje),
      devuelta: o.estado === 'RECIBIDA_PARCIAL' && d.recepcion?.resultado === 'DEVUELTA',
    })),
    ...aMovimiento(o),
  }));
}
