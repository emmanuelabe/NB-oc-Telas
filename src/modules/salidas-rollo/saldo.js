// Cálculo del saldo de un rollo (los metros que le quedan) a partir de sus salidas a corte.
// No toca la base de datos: lo usan este módulo y las órdenes de corte (hoja de tendido).

const num = (v) => (v === null || v === undefined ? null : Number(v));

/** Salidas de un rollo que hacen falta para calcular su saldo (relación "salidas" de Prisma). */
export const SALIDAS_PARA_SALDO = {
  orderBy: { id: 'asc' },
  select: { ordenCorteId: true, metrosAntes: true, metrosQuedan: true, cerradoEn: true },
};

/**
 * Saldo del rollo según su metraje y su última salida: si nunca salió, su metraje; si está en
 * corte, los metros con que salió; si ya se cerró, lo que anotó el cortador que quedó.
 */
export function saldoDe(metraje, ultima) {
  if (!ultima) return num(metraje);
  if (!ultima.cerradoEn) return num(ultima.metrosAntes);
  return num(ultima.metrosQuedan);
}

/**
 * Metros que cuenta un rollo en la hoja de tendido de una orden de corte: si ya salió de bodega
 * para esa orden, los metros con que salió; si no, lo que le queda hoy (su saldo).
 */
export function metrosParaOrden(metraje, salidas, ordenCorteId = null) {
  const lista = salidas ?? [];
  const deEsta = ordenCorteId ? lista.find((s) => s.ordenCorteId === ordenCorteId) : null;
  if (deEsta) return deEsta.metrosAntes === null ? num(metraje) : num(deEsta.metrosAntes);
  return saldoDe(metraje, lista[lista.length - 1] ?? null);
}
