// Inventario por tela sin QR: el kárdex que se llevaba en el Drive y los movimientos que se registran
// a mano en el aplicativo (muestra, reposición, devolución, ajuste, salida a corte de tela sin QR).
// El saldo de una tela es la suma de sus metros (entradas +, salidas −), igual que en el Drive, y su
// valor es la suma de metros × precio por metro de cada fila.
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { redondear } from '@/lib/reglas';
import { fechaHoy } from '@/lib/formato';

/** Tipos que se registran a mano y quién puede registrar cada uno. */
export const TIPOS_MOVIMIENTO = {
  ENTRADA: { texto: 'Entrada', signo: 1, roles: ['ADMIN', 'USUARIO'], pideOp: false },
  SALIDA_CORTE: { texto: 'Salida a corte', signo: -1, roles: ['ADMIN', 'USUARIO', 'CORTE'], pideOp: true },
  MUESTRA: { texto: 'Muestra', signo: -1, roles: ['ADMIN', 'USUARIO', 'CORTE'], pideOp: false },
  REPOSICION: { texto: 'Reposición', signo: -1, roles: ['ADMIN', 'USUARIO', 'CORTE'], pideOp: true },
  DEVOLUCION: { texto: 'Devolución a proveedor', signo: -1, roles: ['ADMIN', 'USUARIO'], pideOp: false, pideMotivo: true },
  AJUSTE: { texto: 'Ajuste de inventario', signo: 0, roles: ['ADMIN', 'USUARIO'], pideOp: false, pideMotivo: true },
};

export const MATERIALES = { PLANO: 'Plano', PUNTO: 'Punto', INDIGO: 'Índigo' };

/** Roles que ven precios y valores (y editan los datos de la tela). */
export const ROLES_CON_PRECIOS = ['ADMIN', 'USUARIO'];

const num = (v) => (v === null || v === undefined ? null : Number(v));

/**
 * Saldo sin QR de cada tela: { [telaId]: { metros, valor, movimientos, ubicaciones, anioDesde, anioHasta, ultimoPrecio } }.
 * Las ubicaciones son las de sus entradas (las más recientes primero).
 */
export async function saldosPorTela(telaIds = null) {
  if (telaIds && !telaIds.length) return {};
  const filtro = telaIds ? Prisma.sql`WHERE m.tela_id = ANY(${telaIds}::int[])` : Prisma.empty;
  const filas = await prisma.$queryRaw`
    SELECT m.tela_id AS id,
           COALESCE(SUM(m.metros), 0)::float AS metros,
           COALESCE(SUM(m.metros * COALESCE(m.precio_metro, 0)), 0)::float AS valor,
           COUNT(*)::int AS movimientos,
           MIN(m.anio_lote) AS "anioDesde", MAX(m.anio_lote) AS "anioHasta",
           (ARRAY_AGG(m.ubicacion ORDER BY m.fecha DESC, m.id DESC) FILTER (WHERE m.ubicacion IS NOT NULL AND m.tipo = 'ENTRADA'))[1:4] AS ubicaciones,
           (ARRAY_AGG(m.precio_metro ORDER BY m.fecha DESC, m.id DESC) FILTER (WHERE m.precio_metro IS NOT NULL))[1]::float AS "ultimoPrecio"
    FROM movimientos_tela m
    ${filtro}
    GROUP BY m.tela_id`;
  return Object.fromEntries(
    filas.map((f) => [
      f.id,
      {
        metros: redondear(f.metros),
        valor: Math.round(f.valor),
        movimientos: f.movimientos,
        ubicaciones: [...new Set(f.ubicaciones ?? [])],
        anioDesde: f.anioDesde,
        anioHasta: f.anioHasta,
        ultimoPrecio: f.ultimoPrecio,
      },
    ]),
  );
}

/** Movimientos de unas telas, los más recientes primero. */
export async function movimientosDeTelas(telaIds, limite = 60) {
  if (!telaIds.length) return [];
  const filas = await prisma.movimientoTela.findMany({
    where: { telaId: { in: telaIds } },
    orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
    take: limite,
    include: { tela: { select: { referencia: true, color: true } }, usuario: { select: { nombre: true } } },
  });
  return filas.map((m) => ({
    id: m.id,
    tipo: m.tipo,
    metros: Number(m.metros),
    fecha: m.fecha.toISOString().slice(0, 10),
    op: m.op,
    factura: m.factura,
    rollos: m.rollos,
    metrosPorRollo: m.metrosPorRollo,
    ubicacion: m.ubicacion,
    precioMetro: num(m.precioMetro),
    anioLote: m.anioLote,
    uso: m.uso,
    motivo: m.motivo,
    origen: m.origen,
    usuario: m.usuario?.nombre ?? null,
    referencia: m.tela.referencia,
    color: m.tela.color,
  }));
}

/** Registra un movimiento hecho en el aplicativo. metros viene positivo (en el ajuste, con su signo). */
export async function registrarMovimiento(datos, usuarioId) {
  const tipo = TIPOS_MOVIMIENTO[datos.tipo];
  const tela = await prisma.tela.findUnique({ where: { id: datos.telaId }, select: { id: true } });
  if (!tela) return { ok: false, error: 'La tela no existe' };

  const metros = tipo.signo === 0 ? datos.metros : tipo.signo * Math.abs(datos.metros);
  if (metros < 0) {
    // No se puede sacar más de lo que hay (en el ajuste sí, porque es para cuadrar con el conteo).
    const saldo = (await saldosPorTela([datos.telaId]))[datos.telaId]?.metros ?? 0;
    if (datos.tipo !== 'AJUSTE' && Math.abs(metros) > saldo + 0.001) {
      return { ok: false, error: `Esta tela solo tiene ${saldo} m sin QR. Revisa los metros o haz primero un ajuste.` };
    }
  }
  // Hoy en Colombia (el servidor de Railway está en UTC: después de las 7 p. m. ya sería "mañana").
  const fecha = datos.fecha ?? new Date(`${fechaHoy()}T00:00:00Z`);
  // El precio de una salida es el último de la tela (para que el valor del inventario baje igual).
  let precioMetro = datos.precioMetro ?? null;
  if (precioMetro === null) precioMetro = (await saldosPorTela([datos.telaId]))[datos.telaId]?.ultimoPrecio ?? null;

  // Año del lote: el de la entrada; en una salida o ajuste, el lote más viejo que aún tiene tela
  // (para que el reporte de antigüedad descuente de ahí, como en el Drive).
  let anioLote = datos.tipo === 'ENTRADA' ? fecha.getUTCFullYear() : null;
  if (anioLote === null) {
    const lotes = await prisma.$queryRaw`
      SELECT anio_lote AS anio, SUM(metros)::float AS metros FROM movimientos_tela
      WHERE tela_id = ${datos.telaId} AND anio_lote IS NOT NULL GROUP BY anio_lote ORDER BY anio_lote`;
    anioLote = (lotes.find((l) => l.metros > 0.005) ?? lotes[lotes.length - 1])?.anio ?? null;
  }

  const mov = await prisma.movimientoTela.create({
    data: {
      telaId: datos.telaId,
      tipo: datos.tipo,
      metros,
      fecha,
      op: datos.op || null,
      factura: datos.factura || null,
      rollos: datos.rollos ?? null,
      metrosPorRollo: datos.metrosPorRollo || null,
      ubicacion: datos.ubicacion || null,
      precioMetro,
      fechaLote: datos.tipo === 'ENTRADA' ? fecha : null,
      anioLote,
      motivo: datos.motivo || null,
      origen: 'APP',
      usuarioId,
    },
  });
  return { ok: true, movimiento: mov };
}

/** Cambia los datos de inventario de una tela (material, subtipo y uso). */
export function actualizarDatosTela(id, { material, subtipo, uso }) {
  return prisma.tela.update({ where: { id }, data: { material, subtipo, uso } });
}

/** Cambia la ubicación de un rollo con QR (de un pedido o sin OC). */
export async function cambiarUbicacionRollo({ rolloId, rolloSinOcId }, ubicacion) {
  if (rolloId) return prisma.recepcionRollo.update({ where: { id: rolloId }, data: { ubicacion } });
  return prisma.rolloSinOc.update({ where: { id: rolloSinOcId }, data: { ubicacion } });
}

/**
 * Reporte del inventario sin QR (como las hojas RESUMEN GENERAL y ANTIGÜEDAD TELAS del Drive):
 * metros y valor por material, y por año del lote. Solo cuenta telas con saldo positivo por material.
 */
export async function reporteInventario() {
  const [porMaterial, porAnio, totales] = await Promise.all([
    prisma.$queryRaw`
      SELECT COALESCE(t.material::text, 'SIN') AS material,
             COUNT(DISTINCT m.tela_id)::int AS telas,
             COALESCE(SUM(m.metros), 0)::float AS metros,
             COALESCE(SUM(m.metros * COALESCE(m.precio_metro, 0)), 0)::float AS valor
      FROM movimientos_tela m JOIN telas t ON t.id = m.tela_id
      GROUP BY 1 ORDER BY 1`,
    prisma.$queryRaw`
      SELECT m.anio_lote AS anio,
             COALESCE(SUM(m.metros), 0)::float AS metros,
             COALESCE(SUM(m.metros * COALESCE(m.precio_metro, 0)), 0)::float AS valor
      FROM movimientos_tela m
      GROUP BY 1 ORDER BY 1 NULLS FIRST`,
    prisma.$queryRaw`
      SELECT COUNT(*)::int AS telas FROM (
        SELECT tela_id FROM movimientos_tela GROUP BY tela_id HAVING SUM(metros) > 0.005
      ) x`,
  ]);
  const total = porMaterial.reduce((a, f) => ({ metros: a.metros + f.metros, valor: a.valor + f.valor }), { metros: 0, valor: 0 });
  return {
    porMaterial: porMaterial.map((f) => ({ ...f, metros: redondear(f.metros), valor: Math.round(f.valor) })),
    porAnio: porAnio.map((f) => ({
      anio: f.anio,
      metros: redondear(f.metros),
      valor: Math.round(f.valor),
      porcentaje: total.metros ? redondear((f.metros / total.metros) * 100) : 0,
    })),
    total: { metros: redondear(total.metros), valor: Math.round(total.valor), telasConSaldo: totales[0]?.telas ?? 0 },
  };
}
