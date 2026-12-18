// Telas e inventario: el catálogo de telas agrupado por categoría (nombre, ej. Lana) con
// sus colores (referencias) y los rollos que hay en inventario.
// Un rollo entra al inventario cuando se escanea (Telas e inventario → Escanear rollos).
// Los escaneos unidos a un pedido solo cuentan si esa tela se quedó (misma regla que
// entraAInventario en reglas.js) y de ahí salen sus metros: el escaneo N de una tela del
// pedido corresponde al rollo N digitado. Las salidas a corte se descuentan: un rollo que está en
// corte (salida sin cerrar) o que se agotó no cuenta, y los metros son su saldo (salidas_rollo).
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { slugTipo, redondear } from '@/lib/reglas';
import { refConColor } from '@/lib/formato';
import { SE_QUEDA } from './sql';

/** Escaneos numerados por línea de pedido (1, 2, 3…) de las telas indicadas (o de todas). */
const escaneosNumerados = (telaIds) => Prisma.sql`
  SELECT e.id, e.tela_id, e.orden_detalle_id, e.rollo_sin_oc_id, e.usuario_id, e.escaneado_en,
         ROW_NUMBER() OVER (PARTITION BY e.orden_detalle_id ORDER BY e.id)::int AS n
  FROM escaneos_rollo e
  ${telaIds ? Prisma.sql`WHERE e.tela_id = ANY(${telaIds}::int[])` : Prisma.empty}`;

/** Escaneos que están en inventario: los sueltos, y los de pedidos cuya tela se quedó. */
const desdeInventario = (telaIds) => Prisma.sql`
  FROM (${escaneosNumerados(telaIds)}) esc
  JOIN telas t                    ON t.id = esc.tela_id
  LEFT JOIN ordenes_compra_detalle d ON d.id = esc.orden_detalle_id
  LEFT JOIN ordenes_compra oc     ON oc.id = d.orden_compra_id
  LEFT JOIN recepciones_detalle rd ON rd.orden_detalle_id = d.id
  LEFT JOIN recepciones_rollos rr ON rr.recepcion_detalle_id = rd.id AND rr.numero = esc.n
  -- Última salida a corte del rollo (si tiene): da su saldo y si está fuera de bodega.
  LEFT JOIN LATERAL (
    SELECT s.id, s.cerrado_en, s.metros_quedan
    FROM salidas_rollo s
    WHERE (rr.id IS NOT NULL AND s.recepcion_rollo_id = rr.id)
       OR (esc.rollo_sin_oc_id IS NOT NULL AND s.rollo_sin_oc_id = esc.rollo_sin_oc_id)
    ORDER BY s.id DESC
    LIMIT 1
  ) sal ON TRUE
  WHERE (esc.orden_detalle_id IS NULL OR ${SE_QUEDA})
    AND (sal.id IS NULL OR (sal.cerrado_en IS NOT NULL AND sal.metros_quedan > 0))`;

/** Metros de un rollo en inventario: su saldo si ya salió a corte, si no su metraje. */
const METROS_ROLLO = Prisma.sql`COALESCE(sal.metros_quedan, rr.metraje)`;

/**
 * Todas las telas agrupadas por categoría, con los rollos y metros en inventario.
 * [{ slug, nombre, rollos, metros, colores: [{ id, referencia, color, etiqueta, fotoUrl, activa, rollos, metros, ultimo }] }]
 */
export async function listarTelasConInventario() {
  const [telas, conteos] = await Promise.all([
    prisma.tela.findMany({
      orderBy: [{ activa: 'desc' }, { referencia: 'asc' }, { color: 'asc' }],
      select: { id: true, referencia: true, nombre: true, color: true, fotoUrl: true, activa: true },
    }),
    prisma.$queryRaw`
      SELECT t.id, COUNT(esc.id)::int AS rollos, COALESCE(SUM(${METROS_ROLLO}), 0)::float AS metros, MAX(esc.escaneado_en) AS ultimo
      ${desdeInventario(null)}
      GROUP BY t.id`,
  ]);
  const porTela = new Map(conteos.map((c) => [c.id, c]));

  const categorias = new Map();
  for (const t of telas) {
    const slug = slugTipo(t.nombre);
    if (!categorias.has(slug)) categorias.set(slug, { slug, nombre: t.nombre.trim(), rollos: 0, metros: 0, colores: [] });
    const c = categorias.get(slug);
    const inv = porTela.get(t.id);
    const color = {
      id: t.id,
      referencia: t.referencia,
      color: t.color,
      // Cómo se muestra dentro de su categoría: el color (o la referencia si no tiene color).
      etiqueta: t.color ?? t.referencia,
      fotoUrl: t.fotoUrl,
      activa: t.activa,
      rollos: inv?.rollos ?? 0,
      metros: redondear(inv?.metros ?? 0),
      ultimo: inv?.ultimo ? new Date(inv.ultimo).toISOString() : null,
    };
    c.colores.push(color);
    c.rollos += color.rollos;
    c.metros = redondear(c.metros + color.metros);
  }
  return [...categorias.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

/** Rollos en inventario de unas telas (los más recientes primero), con su pedido y metros si los tienen. */
export async function rollosEnInventario(telaIds, limite = 200) {
  if (!telaIds.length) return [];
  const filas = await prisma.$queryRaw`
    SELECT esc.id, esc.escaneado_en AS fecha,
           CASE WHEN rd.id IS NULL THEN NULL ELSE esc.n END AS rollo, (${METROS_ROLLO})::float AS metros,
           CASE WHEN rd.id IS NULL THEN NULL
                ELSE (SELECT COUNT(*)::int FROM recepciones_rollos x WHERE x.recepcion_detalle_id = rd.id) END AS "totalRollos",
           t.referencia, t.color, oc.id AS "ordenId", oc.numero,
           (SELECT nombre FROM usuarios u WHERE u.id = esc.usuario_id) AS usuario
    ${desdeInventario(telaIds)}
    ORDER BY esc.id DESC
    LIMIT ${limite}`;
  return filas.map((f) => ({ ...f, referencia: refConColor(f.referencia, f.color), fecha: new Date(f.fecha).toISOString() }));
}

/** Pedidos (órdenes de compra) que incluyen alguna de las telas, con lo pedido y recibido de cada una. */
export async function pedidosDeTelas(telaIds, limite = 100) {
  if (!telaIds.length) return [];
  const ordenes = await prisma.ordenCompra.findMany({
    where: { detalles: { some: { telaId: { in: telaIds } } } },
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
          recepcion: { select: { resultado: true, _count: { select: { rollos: true } } } },
          _count: { select: { escaneos: true } },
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
      rollos: d.recepcion?._count.rollos ?? null,
      escaneados: d._count.escaneos,
    })),
  }));
}

/**
 * Lo que hay en bodega de cada tela activa (referencia + color): los metros de sus rollos con QR más
 * el saldo sin QR (kárdex del Drive), igual que en Inventario de telas. Los rollos que están en corte
 * no cuentan. [{ id, referencia, color, metros, rollos }]
 */
export async function existenciasTelas() {
  const [telas, conQr, sinQr] = await Promise.all([
    prisma.tela.findMany({ where: { activa: true }, select: { id: true, referencia: true, color: true } }),
    prisma.$queryRaw`
      SELECT t.id, COUNT(esc.id)::int AS rollos, COALESCE(SUM(${METROS_ROLLO}), 0)::float AS metros
      ${desdeInventario(null)}
      GROUP BY t.id`,
    prisma.$queryRaw`SELECT tela_id AS id, COALESCE(SUM(metros), 0)::float AS metros FROM movimientos_tela GROUP BY tela_id`,
  ]);
  const qr = new Map(conQr.map((c) => [c.id, c]));
  const saldo = new Map(sinQr.map((s) => [s.id, s.metros]));
  return telas.map((t) => ({
    id: t.id,
    referencia: t.referencia,
    color: t.color ?? '',
    metros: redondear(Math.max(0, saldo.get(t.id) ?? 0) + (qr.get(t.id)?.metros ?? 0)),
    rollos: qr.get(t.id)?.rollos ?? 0,
  }));
}
