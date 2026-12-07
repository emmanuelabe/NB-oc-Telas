// Escáner (prueba, apartado "Telas → Escáner"): se escanea el QR (con la cámara del celular o
// con una pistola lectora) y se guarda en la base de datos (tabla escaneos_rollo) con la tela,
// el pedido (si el QR es de un pedido), fecha, hora y quién escaneó. Además devuelve la
// información de la tela y del pedido para mostrarla en pantalla.
// QR de un pedido: "NB-PED:<id de la línea de la orden>" (distingue referencia + color y pedido).
// QR de la tela sin pedido: "NB-TIPO:<nombre>" (se guarda en el primer color de esa tela).
import { prisma } from '@/lib/prisma';
import { leerCodigoQr, slugTipo, calcularPago, redondear } from '@/lib/reglas';
import { refConColor, deFechaDB } from '@/lib/formato';

/** Últimos escaneos, para revisar y quitar errores. */
export async function ultimosEscaneos(limite = 30) {
  const escaneos = await prisma.escaneoRollo.findMany({
    orderBy: { id: 'desc' },
    take: limite,
    select: {
      id: true,
      escaneadoEn: true,
      usuario: { select: { nombre: true } },
      tela: { select: { referencia: true, nombre: true, color: true } },
      ordenDetalle: { select: { orden: { select: { numero: true } } } },
    },
  });
  return escaneos.map((e) => ({
    id: e.id,
    fecha: e.escaneadoEn.toISOString(),
    referencia: refConColor(e.tela.referencia, e.tela.color),
    nombre: e.tela.nombre,
    numero: e.ordenDetalle?.orden.numero ?? null,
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
          rollos: { orderBy: { numero: 'asc' }, select: { numero: true, metraje: true } },
        },
      },
      orden: {
        select: {
          id: true,
          numero: true,
          fecha: true,
          fechaProgramada: true,
          estado: true,
          proveedor: { select: { nombre: true } },
          recepcion: { select: { fechaLlegada: true, verificador: { select: { nombre: true } } } },
        },
      },
      _count: { select: { escaneos: true } },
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
      fechaEntrada: d.orden.fechaProgramada ? deFechaDB(d.orden.fechaProgramada) : null,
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
    prisma.escaneoRollo.count({ where: { telaId } }),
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

/**
 * Guarda un escaneo y devuelve la información para mostrar:
 * { ok, info: { tela, pedido?, llegada?, escaneos } }
 */
export async function registrarEscaneo(usuarioId, codigo) {
  const texto = String(codigo ?? '').trim().slice(0, 300);
  const leido = leerCodigoQr(texto);
  if (!leido) return { ok: false, error: 'No se leyó ningún código' };

  // QR de una tela dentro de un pedido.
  if (leido.ordenDetalleId) {
    const linea = await prisma.ordenCompraDetalle.findUnique({
      where: { id: leido.ordenDetalleId },
      select: { id: true, telaId: true },
    });
    if (!linea) return { ok: false, error: `El código "${texto}" no corresponde a ningún pedido` };
    await prisma.escaneoRollo.create({ data: { telaId: linea.telaId, ordenDetalleId: linea.id, usuarioId, codigo: texto } });
    return { ok: true, info: await infoTelaPedido(linea.id) };
  }

  // QR de una tela en su color: se guarda la tela y se muestra su último pedido.
  if (leido.telaId) {
    const tela = await prisma.tela.findUnique({ where: { id: leido.telaId }, select: { id: true } });
    if (!tela) return { ok: false, error: `El código "${texto}" no corresponde a ninguna tela registrada` };
    await prisma.escaneoRollo.create({ data: { telaId: tela.id, usuarioId, codigo: texto } });
    return { ok: true, info: await infoTelaColor(tela.id) };
  }

  // QR antiguo de la tela (por nombre) o referencia escrita a mano.
  const telas = await prisma.tela.findMany({
    orderBy: [{ activa: 'desc' }, { referencia: 'asc' }, { color: 'asc' }],
    select: { id: true, referencia: true, nombre: true, color: true, fotoUrl: true },
  });
  const tela = leido.tipo
    ? telas.find((t) => slugTipo(t.nombre) === leido.tipo)
    : telas.find((t) => t.referencia === leido.referencia);
  if (!tela) return { ok: false, error: `El código "${texto}" no corresponde a ninguna tela registrada` };

  await prisma.escaneoRollo.create({ data: { telaId: tela.id, usuarioId, codigo: texto } });
  const escaneos = await prisma.escaneoRollo.count({ where: { telaId: tela.id } });
  return { ok: true, info: { telaId: tela.id, tela: datosTela(tela), pedido: null, llegada: null, escaneos } };
}

/** Quita un escaneo hecho por error. */
export async function quitarEscaneo(escaneoId) {
  const { count } = await prisma.escaneoRollo.deleteMany({ where: { id: escaneoId } });
  return count ? { ok: true } : { ok: false, error: 'No se pudo quitar ese escaneo' };
}
