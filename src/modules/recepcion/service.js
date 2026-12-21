// Recepción de pedidos: lo que el verificador ve y registra.
// Nota: el verificador no ve precios ni valores; por eso aquí no se consultan.
import { prisma } from '@/lib/prisma';
import { aFechaDB, deFechaDB, fechaHoy, formatoNumero, refConColor } from '@/lib/formato';
import { evaluarTolerancia, redondear, armarJustificacionDevolucion, calcularPago, metrosRollos } from '@/lib/reglas';

const incluirPedido = {
  proveedor: { select: { nombre: true } },
  detalles: {
    orderBy: { id: 'asc' },
    select: {
      id: true,
      metraje: true,
      composicion: true,
      ancho: true,
      tela: { select: { id: true, referencia: true, nombre: true, color: true, fotoUrl: true } },
    },
  },
};

function aPedido(orden) {
  const detalles = orden.detalles.map((d) => ({
    id: d.id,
    telaId: d.tela.id,
    referencia: refConColor(d.tela.referencia, d.tela.color),
    color: d.tela.color,
    nombre: d.tela.nombre,
    fotoUrl: d.tela.fotoUrl,
    metrajePedido: Number(d.metraje),
    composicion: d.composicion,
    ancho: d.ancho === null ? null : Number(d.ancho),
  }));
  return {
    id: orden.id,
    numero: orden.numero,
    fecha: deFechaDB(orden.fecha),
    fechaProgramada: orden.fechaProgramada ? deFechaDB(orden.fechaProgramada) : null,
    observaciones: orden.observaciones,
    proveedor: orden.proveedor.nombre,
    detalles,
    totalPedido: redondear(detalles.reduce((s, d) => s + d.metrajePedido, 0)),
  };
}

const porLlegar = { estado: 'PENDIENTE', recepcion: { is: null } };

/** Órdenes pendientes que aún no se han verificado. */
export async function listarPorLlegar() {
  const ordenes = await prisma.ordenCompra.findMany({
    where: porLlegar,
    select: { id: true, numero: true, fecha: true, fechaProgramada: true, observaciones: true, ...incluirPedido },
    orderBy: [{ fechaProgramada: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }],
  });
  return ordenes.map(aPedido);
}

/** Una orden lista para verificar, o null si ya se verificó / no está pendiente. */
export async function obtenerPedidoPorVerificar(id) {
  const orden = await prisma.ordenCompra.findFirst({
    where: { id, ...porLlegar },
    select: { id: true, numero: true, fecha: true, fechaProgramada: true, observaciones: true, ...incluirPedido },
  });
  return orden ? aPedido(orden) : null;
}

/** Últimas verificaciones hechas. */
export async function listarVerificadas({ limite = 15 } = {}) {
  const recepciones = await prisma.recepcion.findMany({
    orderBy: { id: 'desc' },
    take: limite,
    include: {
      verificador: { select: { nombre: true } },
      orden: { select: { id: true, numero: true, estado: true, proveedor: { select: { nombre: true } } } },
      detalles: { select: { resultado: true } },
    },
  });
  return recepciones.map((r) => ({
    id: r.id,
    ordenId: r.orden.id,
    numero: r.orden.numero,
    proveedor: r.orden.proveedor.nombre,
    estado: r.orden.estado,
    fechaLlegada: deFechaDB(r.fechaLlegada),
    registradaEn: r.registradaEn.toISOString(),
    verificador: r.verificador.nombre,
    aceptadas: r.detalles.filter((d) => d.resultado === 'ACEPTADA').length,
    devueltas: r.detalles.filter((d) => d.resultado === 'DEVUELTA').length,
  }));
}

/** Verificación de una orden con el detalle rollo por rollo (o null si no tiene). */
export async function obtenerRecepcion(ordenCompraId) {
  const r = await prisma.recepcion.findUnique({
    where: { ordenCompraId },
    include: {
      verificador: { select: { nombre: true } },
      detalles: {
        orderBy: { ordenDetalleId: 'asc' },
        include: {
          rollos: { orderBy: { numero: 'asc' } },
          ordenDetalle: { select: { metraje: true, tela: { select: { referencia: true, nombre: true, color: true } } } },
        },
      },
    },
  });
  if (!r) return null;

  const detalles = r.detalles.map((d) => {
    const rollos = d.rollos.map((rollo) => Number(rollo.metraje));
    const metrajePedido = Number(d.ordenDetalle.metraje);
    const { llegados: metrajeLlegado, recibidos: metrajeRecibido, rollosDevueltos } = metrosRollos(d.rollos);
    const { dentro } = evaluarTolerancia(metrajePedido, metrajeRecibido);
    return {
      id: d.id,
      ordenDetalleId: d.ordenDetalleId,
      referencia: refConColor(d.ordenDetalle.tela.referencia, d.ordenDetalle.tela.color),
      nombre: d.ordenDetalle.tela.nombre,
      metrajePedido,
      metrajeLlegado,
      diferencia: redondear(metrajeLlegado - metrajePedido),
      rollos,
      metrajeRecibido,
      rollosDetalle: d.rollos.map((r) => ({ numero: r.numero, metraje: Number(r.metraje), devuelto: r.devuelto, motivo: r.motivoDevolucion })),
      justificacionParcial: d.justificacionParcial,
      // Tela que se queda pero no completa (rollos devueltos o parcialidad): "Recibida parcialmente".
      parcial: d.resultado === 'ACEPTADA' && (rollosDevueltos > 0 || Boolean(d.justificacionParcial)),
      dentroTolerancia: dentro,
      resultado: d.resultado,
      motivoDevolucion: d.motivoDevolucion,
      detalleDevolucion: d.detalleDevolucion,
      fotoLlegadaUrl: d.fotoLlegadaUrl,
    };
  });

  return {
    id: r.id,
    fechaLlegada: deFechaDB(r.fechaLlegada),
    registradaEn: r.registradaEn.toISOString(),
    verificador: r.verificador.nombre,
    observaciones: r.observaciones,
    detalles,
  };
}

/**
 * Guarda la verificación completa de una orden y la marca como RECIBIDA.
 * @param datos datos ya validados con recepcionSchema
 */
export async function guardarRecepcion(ordenId, verificadorId, datos, minimoJustificacion = 10, fotos = {}) {
  return prisma.$transaction(async (tx) => {
    const orden = await tx.ordenCompra.findUnique({
      where: { id: ordenId },
      select: {
        estado: true,
        fecha: true,
        detalles: { select: { id: true, metraje: true, tela: { select: { referencia: true, color: true } } } },
        recepcion: { select: { id: true } },
      },
    });
    if (!orden || orden.estado !== 'PENDIENTE' || orden.recepcion) {
      return { ok: false, errores: ['Esta orden ya fue verificada o no está pendiente.'] };
    }

    const idsOrden = new Set(orden.detalles.map((d) => d.id));
    const idsEnviados = datos.lineas.map((l) => l.ordenDetalleId);
    const coinciden =
      idsEnviados.length === idsOrden.size &&
      new Set(idsEnviados).size === idsEnviados.length &&
      idsEnviados.every((id) => idsOrden.has(id));
    if (!coinciden) {
      return { ok: false, errores: ['Las telas no coinciden con la orden. Recarga la página.'] };
    }

    // Tolerancia: se mide con los metros que se quedan (sin los rollos devueltos).
    // - Por encima del máximo: no se puede recibir (devolver rollos o la tela).
    // - Por debajo del mínimo, o con rollos devueltos: solo "recibida parcialmente", justificándolo.
    const detallesPorId = new Map(orden.detalles.map((d) => [d.id, d]));
    const errores = [];
    const parciales = new Set();
    datos.lineas.forEach((linea, i) => {
      if (linea.resultado !== 'ACEPTADA') return;
      const detalle = detallesPorId.get(linea.ordenDetalleId);
      const nombre = refConColor(detalle.tela.referencia, detalle.tela.color);
      const { recibidos } = metrosRollos(linea.rollos);
      const { minimo, maximo } = evaluarTolerancia(Number(detalle.metraje), recibidos);
      if (recibidos > maximo) {
        errores.push(`Tela ${i + 1} (${nombre}): quedan ${formatoNumero(recibidos)} m y lo máximo aceptable es ${formatoNumero(maximo)} m. Devuelve rollos o la tela.`);
        return;
      }
      const esParcial = linea.parcial || recibidos < minimo || linea.rollos.some((r) => r.devuelto);
      if (!esParcial) return;
      if (!linea.parcial) {
        errores.push(`Tela ${i + 1} (${nombre}): quedan ${formatoNumero(recibidos)} m de ${formatoNumero(detalle.metraje)} m pedidos. Escoge "Se recibe parcialmente".`);
      } else if (!linea.rollos.some((r) => r.devuelto) && (linea.justificacionParcial ?? '').length < minimoJustificacion) {
        // Con rollos devueltos el motivo de cada rollo ya explica la parcialidad (el comentario es opcional).
        errores.push(`Tela ${i + 1} (${nombre}): escribe por qué se recibe parcialmente (mínimo ${minimoJustificacion} caracteres).`);
      } else parciales.add(linea.ordenDetalleId);
    });
    if (errores.length) return { ok: false, errores };

    // Estado final: todo cuadra (todas las telas aceptadas, ya validadas dentro de la tolerancia)
    // => RECIBIDA automáticamente. Si algo no cuadra, el verificador debe escoger el estado.
    // (Se decide antes de guardar nada, para no dejar una verificación a medias.)
    const hayRollosDevueltos = datos.lineas.some((l) => l.resultado === 'ACEPTADA' && l.rollos.some((r) => r.devuelto));
    // Rollos devueltos y parcialidades de las telas aceptadas, para la justificación del estado.
    const detalleParcial = () =>
      datos.lineas
        .filter((l) => l.resultado === 'ACEPTADA' && (l.rollos.some((r) => r.devuelto) || parciales.has(l.ordenDetalleId)))
        .map((l) => {
          const d = detallesPorId.get(l.ordenDetalleId);
          const { recibidos } = metrosRollos(l.rollos);
          const rollos = l.rollos
            .map((r, k) => (r.devuelto ? `${k + 1} (${formatoNumero(r.metraje)} m, ${r.motivo.toLowerCase()})` : null))
            .filter(Boolean);
          return `${refConColor(d.tela.referencia, d.tela.color)}: se quedan ${formatoNumero(recibidos)} m${
            rollos.length ? `, se devuelven los rollos ${rollos.join(', ')}` : ''
          }${l.justificacionParcial ? `: ${l.justificacionParcial}` : ''}`;
        })
        .join('\n');
    const todoBien = datos.lineas.every((l) => l.resultado === 'ACEPTADA') && !hayRollosDevueltos && parciales.size === 0;
    let estadoFinal = 'RECIBIDA';
    let justificacion = 'Verificación de llegada: todo cuadró';
    if (!todoBien) {
      if (!datos.estadoOrden) {
        return { ok: false, errores: ['Hay telas que no cuadran: escoge qué pasa con el pedido.'] };
      }
      estadoFinal = datos.estadoOrden;
      const hayAceptadas = datos.lineas.some((l) => l.resultado === 'ACEPTADA');
      const hayDevueltas = datos.lineas.some((l) => l.resultado === 'DEVUELTA') || hayRollosDevueltos || parciales.size > 0;
      if (estadoFinal === 'RECIBIDA_PARCIAL' && !(hayAceptadas && hayDevueltas)) {
        return { ok: false, errores: ['"Recibida parcialmente" necesita al menos una tela aceptada y algo devuelto o incompleto.'] };
      }
      if (estadoFinal === 'DEVUELTA' || estadoFinal === 'RECIBIDA_PARCIAL') {
        // La justificación se arma con las razones de cada tela devuelta (no se escribe dos veces).
        const devueltas = datos.lineas
          .filter((l) => l.resultado === 'DEVUELTA')
          .map((l) => ({
            referencia: refConColor(detallesPorId.get(l.ordenDetalleId).tela.referencia, detallesPorId.get(l.ordenDetalleId).tela.color),
            motivo: l.motivoDevolucion,
            razones: l.detalleDevolucion,
          }));
        justificacion = armarJustificacionDevolucion(devueltas, datos.justificacionEstado, detalleParcial());
      } else {
        justificacion = [datos.justificacionEstado || 'Verificación de llegada: hay telas que no cuadran, pendiente por definir', detalleParcial()]
          .filter(Boolean)
          .join('\n');
      }
    }

    // La fecha de llegada es automática: el día en que se registra la verificación (hora de Colombia).
    const fechaLlegada = fechaHoy();
    if (fechaLlegada < deFechaDB(orden.fecha)) {
      return { ok: false, errores: ['La fecha de compra de esta orden es posterior a hoy; revisa la orden antes de verificarla.'] };
    }

    const recepcion = await tx.recepcion.create({
      data: {
        ordenCompraId: ordenId,
        verificadorId,
        fechaLlegada: aFechaDB(fechaLlegada),
        observaciones: datos.observaciones || null,
        detalles: {
          create: datos.lineas.map((linea) => ({
            ordenDetalleId: linea.ordenDetalleId,
            resultado: linea.resultado,
            motivoDevolucion: linea.resultado === 'DEVUELTA' ? linea.motivoDevolucion : null,
            detalleDevolucion: linea.resultado === 'DEVUELTA' ? linea.detalleDevolucion || null : null,
            fotoLlegadaUrl: fotos[linea.ordenDetalleId] ?? null,
            justificacionParcial: parciales.has(linea.ordenDetalleId) ? linea.justificacionParcial || null : null,
            rollos: {
              create: linea.rollos.map((r, i) => {
                // Si la tela completa se devuelve, todos sus rollos quedan devueltos.
                const devuelto = linea.resultado === 'DEVUELTA' || r.devuelto;
                // Motivo del rollo: se guarda si se marcó (también cuando se devolvieron todos los rollos).
                return { numero: i + 1, metraje: r.metraje, devuelto, motivoDevolucion: r.devuelto && r.motivo ? r.motivo : null };
              }),
            },
          })),
        },
      },
    });

    // Fecha de entrada: se pone sola cuando el pedido queda recibido (completo o parcialmente).
    const recibido = estadoFinal === 'RECIBIDA' || estadoFinal === 'RECIBIDA_PARCIAL';
    await tx.ordenCompra.update({
      where: { id: ordenId },
      data: { estado: estadoFinal, ...(recibido ? { fechaProgramada: aFechaDB(fechaLlegada) } : {}) },
    });
    await tx.cambioEstadoOrden.create({
      data: {
        ordenCompraId: ordenId,
        usuarioId: verificadorId,
        estadoAnterior: 'PENDIENTE',
        estadoNuevo: estadoFinal,
        justificacion,
      },
    });
    return { ok: true, id: recepcion.id };
  });
}

/**
 * Devoluciones: pedidos devueltos completos y pedidos recibidos parcialmente
 * (de estos solo las telas que se devolvieron), con su justificación.
 */
export async function listarDevoluciones() {
  const ordenes = await prisma.ordenCompra.findMany({
    where: { estado: { in: ['DEVUELTA', 'RECIBIDA_PARCIAL'] } },
    orderBy: { id: 'desc' },
    include: {
      proveedor: { select: { nombre: true } },
      recepcion: { select: { fechaLlegada: true, verificador: { select: { nombre: true } } } },
      cambiosEstado: {
        where: { estadoNuevo: { in: ['DEVUELTA', 'RECIBIDA_PARCIAL'] } },
        orderBy: { id: 'desc' },
        take: 1,
        include: { usuario: { select: { nombre: true } } },
      },
      detalles: {
        orderBy: { id: 'asc' },
        include: {
          tela: { select: { id: true, referencia: true, nombre: true, color: true, fotoUrl: true } },
          recepcion: { include: { rollos: { orderBy: { numero: 'asc' }, select: { numero: true, metraje: true, devuelto: true, motivoDevolucion: true } } } },
        },
      },
    },
  });

  return ordenes.map((o) => {
    const cambio = o.cambiosEstado[0];
    // De un pedido recibido parcialmente solo se listan las telas devueltas.
    // (y las aceptadas a las que se les devolvieron rollos o llegaron incompletas).
    const detalles =
      o.estado === 'RECIBIDA_PARCIAL'
        ? o.detalles.filter(
            (d) =>
              d.recepcion?.resultado === 'DEVUELTA' ||
              d.recepcion?.rollos.some((r) => r.devuelto) ||
              d.recepcion?.justificacionParcial,
          )
        : o.detalles;
    return {
      id: o.id,
      estado: o.estado,
      numero: o.numero,
      proveedor: o.proveedor.nombre,
      fechaLlegada: o.recepcion ? deFechaDB(o.recepcion.fechaLlegada) : null,
      verificador: o.recepcion?.verificador.nombre ?? null,
      fechaDevolucion: cambio ? cambio.fecha.toISOString() : null,
      devolvio: cambio?.usuario.nombre ?? null,
      justificacion: cambio?.justificacion ?? null,
      telas: detalles.map((d) => {
        const metrajePedido = Number(d.metraje);
        const metrajeLlegado = d.recepcion ? redondear(d.recepcion.rollos.reduce((s, r) => s + Number(r.metraje), 0)) : 0;
        return {
          id: d.id,
          referencia: refConColor(d.tela.referencia, d.tela.color),
          color: d.tela.color,
          nombre: d.tela.nombre,
          fotoUrl: d.tela.fotoUrl,
          metrajePedido,
          metrajeLlegado,
          rollos: d.recepcion?.rollos.length ?? 0,
          metrajeRecibido: d.recepcion ? metrosRollos(d.recepcion.rollos).recibidos : 0,
          rollosDevueltos: (d.recepcion?.rollos ?? [])
            .filter((r) => r.devuelto && d.recepcion.resultado === 'ACEPTADA')
            .map((r) => ({ numero: r.numero, metraje: Number(r.metraje), motivo: r.motivoDevolucion })),
          justificacionParcial: d.recepcion?.justificacionParcial ?? null,
          dentroTolerancia: evaluarTolerancia(metrajePedido, metrajeLlegado).dentro,
          resultado: d.recepcion?.resultado ?? null,
          motivoDevolucion: d.recepcion?.motivoDevolucion ?? null,
          detalleDevolucion: d.recepcion?.detalleDevolucion ?? null,
          fotoLlegadaUrl: d.recepcion?.fotoLlegadaUrl ?? null,
        };
      }),
    };
  });
}

/**
 * Datos para imprimir las etiquetas QR de una orden. Si la orden ya se verificó: una etiqueta
 * por rollo recibido, cada una con el QR de ese rollo (NB-ROLLO:<id>; las telas devueltas no se
 * etiquetan). Si no: una etiqueta por tela con el QR de la tela del pedido (NB-PED:<id>).
 */
export async function obtenerEtiquetasOrden(ordenCompraId) {
  const orden = await prisma.ordenCompra.findUnique({
    where: { id: ordenCompraId },
    select: {
      id: true,
      numero: true,
      estado: true,
      fecha: true,
      proveedor: { select: { nombre: true } },
      recepcion: { select: { fechaLlegada: true } },
      detalles: {
        orderBy: { id: 'asc' },
        select: {
          id: true,
          metraje: true,
          tela: { select: { referencia: true, nombre: true, color: true } },
          recepcion: {
            select: {
              resultado: true,
              _count: { select: { rollos: true } },
              rollos: { where: { devuelto: false }, orderBy: { numero: 'asc' }, select: { id: true, numero: true, metraje: true } },
            },
          },
        },
      },
    },
  });
  if (!orden) return null;

  const verificada = Boolean(orden.recepcion);
  const { porLinea } = calcularPago(
    orden.estado,
    orden.detalles.map((d) => ({ subtotal: 0, resultado: d.recepcion?.resultado ?? null })),
  );
  const telas = orden.detalles
    .map((d, i) => ({ d, seQueda: porLinea[i] ?? d.recepcion?.resultado === 'ACEPTADA' }))
    .filter(({ seQueda }) => !verificada || seQueda)
    .map(({ d }) => ({
      ordenDetalleId: d.id,
      referencia: d.tela.referencia,
      color: d.tela.color,
      nombre: d.tela.nombre,
      metrajePedido: Number(d.metraje),
      totalRollos: d.recepcion?._count.rollos ?? 0, // incluye los devueltos (la numeración es la de llegada)
      rollos: (d.recepcion?.rollos ?? []).map((r) => ({ id: r.id, numero: r.numero, metraje: Number(r.metraje) })),
    }));

  return {
    id: orden.id,
    numero: orden.numero,
    estado: orden.estado,
    proveedor: orden.proveedor.nombre,
    fechaCompra: deFechaDB(orden.fecha),
    fechaLlegada: verificada ? deFechaDB(orden.recepcion.fechaLlegada) : null,
    telas,
  };
}
