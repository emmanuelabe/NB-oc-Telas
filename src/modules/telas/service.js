// Catálogo de telas. Una tela es referencia + color (ej. JACQUARD · Azul). Se crean al registrar
// una OC con una tela nueva, o desde Telas → Agregar tela.
import { prisma } from '@/lib/prisma';
import { calcularPago, redondear, slugTipo } from '@/lib/reglas';
import { refConColor } from '@/lib/formato';

export function listarTelas({ busqueda = '', soloActivas = false } = {}) {
  const q = busqueda.trim();
  const where = {};
  if (soloActivas) where.activa = true;
  if (q) {
    where.OR = [
      { referencia: { contains: q, mode: 'insensitive' } },
      { color: { contains: q, mode: 'insensitive' } },
      { nombre: { contains: q, mode: 'insensitive' } },
    ];
  }
  return prisma.tela.findMany({
    where,
    // Primero las habilitadas, luego las deshabilitadas.
    orderBy: [{ activa: 'desc' }, { referencia: 'asc' }, { color: 'asc' }],
    select: { id: true, referencia: true, nombre: true, color: true, fotoUrl: true, activa: true },
  });
}

/** Habilita o deshabilita una tela. */
export function cambiarActivaTela(id, activa) {
  return prisma.tela.update({ where: { id }, data: { activa } });
}

/** Habilita o deshabilita todos los colores de una tela a la vez (no borra nada: solo la oculta). */
export function cambiarActivaTelas(ids, activa) {
  return prisma.tela.updateMany({ where: { id: { in: ids } }, data: { activa } });
}

/** Normaliza la referencia para evitar duplicados como "ab-10" y "AB-10". */
export const normalizarReferencia = (ref) => String(ref).trim().toUpperCase();

/** Cambia la foto de la tela y devuelve la ruta de la foto anterior (para borrarla). */
export async function cambiarFotoTela(id, fotoUrl) {
  const tela = await prisma.tela.findUnique({ where: { id }, select: { fotoUrl: true } });
  if (!tela) return { ok: false, error: 'La tela no existe' };
  await prisma.tela.update({ where: { id }, data: { fotoUrl } });
  return { ok: true, fotoAnterior: tela.fotoUrl };
}

/** Crea una tela en el catálogo (sin necesidad de una orden de compra). */
export async function crearTela({ referencia, nombre, color }, fotoUrl = null) {
  // Una tela se identifica por referencia + color.
  const existe = await prisma.tela.findFirst({ where: { referencia, color } });
  if (existe) {
    const extra = existe.activa ? '' : ' (está deshabilitada: puedes habilitarla en la lista)';
    const cual = color ? `${referencia} de color ${color}` : `${referencia} sin color`;
    return { ok: false, errores: { referencia: `Ya existe la tela ${cual}${extra}` } };
  }
  // Si la referencia ya existe en otro color, se usa el mismo nombre de tela.
  const otra = await prisma.tela.findFirst({ where: { referencia }, select: { nombre: true } });
  const tela = await prisma.tela.create({ data: { referencia, nombre: otra?.nombre ?? nombre, color, fotoUrl } });
  return { ok: true, tela };
}

/** Proveedores a los que se les ha comprado cada tela: { [telaId]: ['Fatelares', …] } */
export async function proveedoresPorTela() {
  const filas = await prisma.ordenCompraDetalle.findMany({
    distinct: ['telaId', 'ordenCompraId'],
    select: { telaId: true, orden: { select: { proveedor: { select: { nombre: true } } } } },
  });
  const mapa = {};
  for (const f of filas) {
    const lista = (mapa[f.telaId] ??= []);
    if (!lista.includes(f.orden.proveedor.nombre)) lista.push(f.orden.proveedor.nombre);
  }
  return mapa;
}

export function obtenerTela(id) {
  return prisma.tela.findUnique({
    where: { id },
    select: { id: true, referencia: true, nombre: true, color: true, fotoUrl: true, activa: true },
  });
}

/**
 * Resumen de una categoría (tipo) de tela: sus colores con los rollos y metros recibidos.
 * La categoría es el nombre de la tela; dentro de ella cada tela se distingue por su color.
 * Cuenta los rollos de las telas que se quedaron: pedidos RECIBIDA (todas) y
 * RECIBIDA_PARCIAL (solo las aceptadas). No descuenta lo que se haya usado después.
 */
export async function resumenPorTipo(slug) {
  const telas = (
    await prisma.tela.findMany({
      orderBy: [{ activa: 'desc' }, { referencia: 'asc' }, { color: 'asc' }],
      select: { id: true, referencia: true, nombre: true, color: true, fotoUrl: true, activa: true },
    })
  ).filter((t) => slugTipo(t.nombre) === slug);
  if (!telas.length) return null;

  const detalles = await prisma.ordenCompraDetalle.findMany({
    where: { telaId: { in: telas.map((t) => t.id) }, recepcion: { isNot: null } },
    select: {
      telaId: true,
      orden: { select: { estado: true } },
      recepcion: { select: { resultado: true, rollos: { where: { devuelto: false }, select: { metraje: true } } } },
    },
  });

  const porTela = new Map(telas.map((t) => [t.id, { rollos: 0, metros: 0 }]));
  for (const d of detalles) {
    const { porLinea } = calcularPago(d.orden.estado, [{ subtotal: 0, resultado: d.recepcion.resultado }]);
    if (porLinea[0] !== true) continue; // devuelta, anulada o aún sin cerrar
    const acum = porTela.get(d.telaId);
    acum.rollos += d.recepcion.rollos.length;
    acum.metros += d.recepcion.rollos.reduce((s, r) => s + Number(r.metraje), 0);
  }

  const colores = telas.map((t) => ({
    id: t.id,
    color: t.color ?? t.referencia,
    fotoUrl: t.fotoUrl,
    activa: t.activa,
    rollos: porTela.get(t.id).rollos,
    metros: redondear(porTela.get(t.id).metros),
  }));

  return {
    slug,
    nombre: telas[0].nombre.trim(),
    colores,
    totalRollos: colores.reduce((s, c) => s + c.rollos, 0),
    totalMetros: redondear(colores.reduce((s, c) => s + c.metros, 0)),
  };
}

/**
 * Todas las telas agrupadas por categoría (nombre, ej. Jacquard); dentro de cada una, sus colores.
 * [{ slug, nombre, colores: [{ id, referencia, color, etiqueta, fotoUrl, activa }] }]
 */
export async function listarCategoriasTelas() {
  const telas = await prisma.tela.findMany({
    orderBy: [{ activa: 'desc' }, { referencia: 'asc' }, { color: 'asc' }],
    select: { id: true, referencia: true, nombre: true, color: true, fotoUrl: true, activa: true, material: true, subtipo: true, uso: true },
  });
  const categorias = new Map();
  for (const t of telas) {
    const slug = slugTipo(t.nombre);
    if (!categorias.has(slug)) categorias.set(slug, { slug, nombre: t.nombre.trim(), colores: [] });
    categorias.get(slug).colores.push({
      id: t.id,
      referencia: t.referencia,
      color: t.color,
      // Cómo se muestra dentro de su categoría: el color (o la referencia si no tiene color).
      etiqueta: t.color ?? t.referencia,
      fotoUrl: t.fotoUrl,
      activa: t.activa,
      material: t.material,
      subtipo: t.subtipo,
      uso: t.uso,
    });
  }
  return [...categorias.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

/** Pedidos (órdenes de compra) que incluyen alguna de las telas, con lo pedido de cada una. */
export async function pedidosDeTelas(telaIds, limite = 100, proveedor = '') {
  if (!telaIds.length) return [];
  const ordenes = await prisma.ordenCompra.findMany({
    where: {
      detalles: { some: { telaId: { in: telaIds } } },
      // Si se filtra por proveedor, solo sus pedidos.
      ...(proveedor ? { proveedor: { nombre: proveedor } } : {}),
    },
    orderBy: { id: 'desc' },
    take: limite,
    select: {
      id: true,
      numero: true,
      fecha: true,
      estado: true,
      proveedor: { select: { nombre: true } },
      detalles: {
        where: { telaId: { in: telaIds } },
        orderBy: { id: 'asc' },
        select: {
          id: true,
          metraje: true,
          tela: { select: { referencia: true, color: true } },
          recepcion: { select: { resultado: true, justificacionParcial: true, rollos: { select: { devuelto: true } } } },
        },
      },
    },
  });
  return ordenes.map((o) => ({
    id: o.id,
    numero: o.numero,
    fecha: o.fecha.toISOString().slice(0, 10),
    estado: o.estado,
    proveedor: o.proveedor.nombre,
    telas: o.detalles.map((d) => ({
      id: d.id,
      referencia: refConColor(d.tela.referencia, d.tela.color),
      metraje: Number(d.metraje),
      resultado: d.recepcion?.resultado ?? null,
      parcial:
        d.recepcion?.resultado === 'ACEPTADA' &&
        (d.recepcion.rollos.some((r) => r.devuelto) || Boolean(d.recepcion.justificacionParcial)),
      rollos: d.recepcion ? d.recepcion.rollos.filter((r) => !r.devuelto).length : null,
    })),
  }));
}
