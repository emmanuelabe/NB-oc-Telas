// Lógica y acceso a datos de las órdenes de compra.
import { prisma } from '@/lib/prisma';
import { guardarImagen, eliminarImagen } from '@/lib/uploads';
import {
  aFechaDB,
  deFechaDB,
  numeroOC,
  ESTADOS_ORDEN,
  ESTADOS_FINALES,
  ESTADOS_SOLO_VERIFICADOS,
  ESTADOS_CON_JUSTIFICACION,
} from '@/lib/formato';
import { calcularSubtotal, redondear, evaluarTolerancia } from '@/lib/reglas';

export const POR_PAGINA = 20;

const incluirDetalle = {
  proveedor: { select: { id: true, nombre: true, telefono: true, correo: true } },
  detalles: {
    orderBy: { id: 'asc' },
    include: { tela: { select: { id: true, referencia: true, nombre: true, fotoUrl: true } } },
  },
};

/** Convierte la orden de la BD a un objeto simple (sin Decimal ni Date). */
function aOrdenPlana(orden) {
  return {
    id: orden.id,
    numero: numeroOC(orden.id),
    fecha: deFechaDB(orden.fecha),
    fechaProgramada: orden.fechaProgramada ? deFechaDB(orden.fechaProgramada) : null,
    estado: orden.estado,
    observaciones: orden.observaciones,
    valorTotal: Number(orden.valorTotal),
    proveedor: orden.proveedor,
    detalles: orden.detalles.map((d) => ({
      id: d.id,
      telaId: d.tela.id,
      referencia: d.tela.referencia,
      nombre: d.tela.nombre,
      fotoUrl: d.tela.fotoUrl,
      metraje: Number(d.metraje),
      precioUnitario: Number(d.precioUnitario),
      subtotal: calcularSubtotal(d.metraje, d.precioUnitario),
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

/** Búsqueda por referencia de tela, fecha de la orden y/o fecha programada, paginada. */
export async function listarOrdenes({
  referencia = '',
  desde = '',
  hasta = '',
  progDesde = '',
  progHasta = '',
  pagina = 1,
} = {}) {
  const where = {};
  const ref = referencia.trim();
  if (ref) {
    where.detalles = { some: { tela: { referencia: { contains: ref, mode: 'insensitive' } } } };
  }
  const fecha = rangoFechas(desde, hasta);
  if (fecha) where.fecha = fecha;
  const fechaProgramada = rangoFechas(progDesde, progHasta);
  if (fechaProgramada) where.fechaProgramada = fechaProgramada;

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

      return tx.ordenCompra.create({
        data: {
          proveedorId: datos.proveedorId,
          fecha: aFechaDB(datos.fecha),
          fechaProgramada: aFechaDB(datos.fechaProgramada),
          observaciones: datos.observaciones || null,
          // Valor total = suma de (metraje × precio por metro). Se calcula aquí, no se confía en el navegador.
          valorTotal: redondear(datos.lineas.reduce((s, l) => s + calcularSubtotal(l.metraje, l.precioUnitario), 0)),
          detalles: { create: detalles },
        },
      });
    });

    return { ok: true, id: orden.id };
  } catch (error) {
    // Si algo falla, no dejamos fotos huérfanas en disco.
    await Promise.all(Object.values(fotosGuardadas).map(eliminarImagen));
    throw error;
  }
}

/** true si la verificación existe y todo cuadró: todas las telas aceptadas y dentro de la tolerancia. */
export function verificacionTodoBien(recepcion) {
  if (!recepcion) return false;
  return recepcion.detalles.every((d) => {
    if (d.resultado !== 'ACEPTADA') return false;
    const llegado = redondear(d.rollos.reduce((s, r) => s + Number(r.metraje), 0));
    return evaluarTolerancia(Number(d.ordenDetalle.metraje), llegado).dentro;
  });
}

/**
 * Cambia el estado de la orden a mano y lo registra en el historial. Reglas:
 * - Devuelta es permanente: no se puede cambiar después.
 * - Anulada y Devuelta exigen justificación.
 * - Devuelta y Pendiente por verificación solo después de verificar.
 * - Recibida solo si se verificó y todo cuadró, o desde "Pendiente por verificación"
 *   con justificación (la empresa decide quedarse con el pedido aunque no cuadró).
 */
export async function cambiarEstadoOrden({ id, estado, justificacion, usuarioId, minimoJustificacion }) {
  return prisma.$transaction(async (tx) => {
    const orden = await tx.ordenCompra.findUnique({
      where: { id },
      select: {
        estado: true,
        recepcion: {
          select: {
            detalles: {
              select: { resultado: true, rollos: { select: { metraje: true } }, ordenDetalle: { select: { metraje: true } } },
            },
          },
        },
      },
    });
    if (!orden) return { ok: false, error: 'La orden no existe' };
    if (ESTADOS_FINALES.includes(orden.estado)) {
      return { ok: false, error: 'Este pedido fue devuelto: su estado es permanente y no se puede cambiar.' };
    }
    if (orden.estado === estado) return { ok: false, error: 'La orden ya está en ese estado' };

    const verificada = Boolean(orden.recepcion);
    const nombre = ESTADOS_ORDEN[estado];
    if (!verificada && ESTADOS_SOLO_VERIFICADOS.includes(estado)) {
      return { ok: false, error: `Solo se puede marcar como "${nombre}" después de verificar el pedido.` };
    }
    if (estado === 'RECIBIDA' && !verificacionTodoBien(orden.recepcion)) {
      if (orden.estado !== 'POR_VERIFICAR') {
        return {
          ok: false,
          error:
            'Solo se puede marcar como "Recibida" si el pedido fue verificado y todo cuadró, o si está "Pendiente por verificación" (con justificación).',
        };
      }
      if (justificacion.length < minimoJustificacion) {
        return {
          ok: false,
          error: `El pedido no cuadró en la verificación. Para recibirlo de todas formas escribe una justificación de al menos ${minimoJustificacion} caracteres.`,
        };
      }
    }
    if (ESTADOS_CON_JUSTIFICACION.includes(estado) && justificacion.length < minimoJustificacion) {
      return { ok: false, error: `Para marcar como "${nombre}" escribe una justificación de al menos ${minimoJustificacion} caracteres.` };
    }

    await tx.ordenCompra.update({ where: { id }, data: { estado } });
    await tx.cambioEstadoOrden.create({
      data: { ordenCompraId: id, usuarioId, estadoAnterior: orden.estado, estadoNuevo: estado, justificacion: justificacion || null },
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
