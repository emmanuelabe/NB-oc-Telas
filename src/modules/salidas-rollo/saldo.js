// Cálculo del saldo de un rollo (los metros que le quedan) a partir de sus salidas a corte, y de lo que
// queda después de anotar cuánto se usó en una orden de corte.
// No toca la base de datos: lo usan este módulo, las órdenes de corte y el formulario (en el navegador).

const num = (v) => (v === null || v === undefined ? null : Number(v));
const r2 = (n) => Math.round(n * 100) / 100;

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
  const deEsta = ordenCorteId ? lista.findLast((s) => s.ordenCorteId === ordenCorteId) : null;
  if (deEsta) return deEsta.metrosAntes === null ? num(metraje) : num(deEsta.metrosAntes);
  return saldoDe(metraje, lista[lista.length - 1] ?? null);
}

/**
 * Lo que queda de un rollo según lo que se anotó en la orden de corte. `antes` son los metros que
 * tenía el rollo al salir de bodega (null si no tenía metros anotados).
 * - gastoTodo: se usó todo, quedan 0.
 * - usados: metros que se usaron (no más de los que tenía); quedan = antes − usados.
 * - Si el rollo no tenía metros anotados no hay de dónde restar: se anota lo que quedó (quedan).
 * -> { abierto: true } si no se anotó nada (el rollo sigue en corte),
 *    { gastoTodo, metrosUsados, metrosQuedan } o { error }.
 */
export function calcularUso(antes, { usados = null, gastoTodo = false, quedan = null } = {}, codigo = 'el rollo') {
  if (gastoTodo) return { gastoTodo: true, metrosUsados: antes === null ? null : num(antes), metrosQuedan: 0 };
  if (antes === null || antes === undefined) {
    if (quedan === null || quedan === undefined) return { abierto: true };
    if (quedan < 0) return { error: `${codigo}: los metros que quedaron no pueden ser negativos.` };
    return { gastoTodo: r2(quedan) === 0, metrosUsados: null, metrosQuedan: r2(quedan) };
  }
  if (usados === null || usados === undefined) return { abierto: true };
  if (usados < 0) return { error: `${codigo}: los metros usados no pueden ser negativos.` };
  if (r2(usados) > r2(antes)) {
    return { error: `${codigo} tenía ${r2(antes)} m y se anotaron ${r2(usados)} m usados. Si se usó todo, marca "Se gastó todo".` };
  }
  const metrosUsados = r2(usados);
  const metrosQuedan = r2(antes - metrosUsados);
  return { gastoTodo: metrosQuedan === 0, metrosUsados, metrosQuedan };
}
