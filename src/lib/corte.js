// Cálculos de la orden de corte (hoja de tendido). Se usan en el servidor y en el navegador.
//
// Cómo funciona la hoja:
// - Arriba: cuántas prendas se cortan por color y talla (MINI … S-M) y su TOTAL.
// - Trazos: cada columna "CAPAS" es un trazo (molde de corte). Su largo en metros va en la fila TRAZO
//   y en ESPIGAS se anota qué lleva ese trazo (ej. las tallas).
// - Tendido: por cada tela (rollo o lote) se anota los METROS que hay y cuántas CAPAS se tendieron en
//   cada trazo. Metros extendidos = suma de (capas × largo del trazo).
// - Sobrantes/faltantes = extendidos + retazo + sesgos − metros de la tela (los sesgos son opcionales).
//   Negativo: sobró tela. Positivo: faltó tela.
// - Los metros extendidos y el sobrante/faltante también se pueden escribir a mano (extendidosReal y
//   diferenciaReal): lo escrito vale más que la cuenta.

/** Tallas de la hoja, en el orden en que aparecen. */
export const TALLAS_CORTE = ['MINI', 'XXXS', 'XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXS-XS', 'S-M'];

/** Trazos (columnas "CAPAS") con los que empieza una hoja nueva, y el máximo que se pueden agregar. */
export const TRAZOS_INICIALES = 3;
export const MAX_TRAZOS = 30;

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const r2 = (n) => Math.round(n * 100) / 100;

/** Total de prendas de un color (suma de sus tallas). tallas = { MINI: 0, XXS: 41, … } */
export const totalColor = (tallas = {}) => TALLAS_CORTE.reduce((s, t) => s + num(tallas[t]), 0);

/** Totales por talla de todos los colores y el total general. */
export function totalesPorTalla(colores = []) {
  const porTalla = Object.fromEntries(TALLAS_CORTE.map((t) => [t, colores.reduce((s, c) => s + num(c.tallas?.[t]), 0)]));
  return { porTalla, total: Object.values(porTalla).reduce((s, n) => s + n, 0) };
}

/** Metros extendidos de una tela: suma de capas × largo de cada trazo. */
export function metrosExtendidos(capas = [], trazos = []) {
  let total = 0;
  for (let i = 0; i < capas.length; i++) total += num(capas[i]) * num(trazos[i]?.largo);
  return r2(total);
}

const escrito = (v) => v !== null && v !== undefined && String(v).trim() !== '';

/** Metros extendidos de una fila del tendido: los que escribieron a mano o, si no, capas × trazo. */
export const extendidosDe = (tendido, trazos = []) =>
  escrito(tendido.extendidosReal) ? r2(num(tendido.extendidosReal)) : metrosExtendidos(tendido.capas ?? [], trazos);

/** Sobrante o faltante según la cuenta (sin mirar lo escrito a mano): extendidos + retazo + sesgos − metros. */
export const diferenciaCalculada = (tendido, trazos = []) =>
  r2(extendidosDe(tendido, trazos) + num(tendido.retazo) + num(tendido.sesgo) - num(tendido.metros));

/** Sobrante (negativo) o faltante (positivo) de una tela: el escrito a mano o, si no, el calculado. */
export function sobranteFaltante(tendido, trazos = []) {
  if (escrito(tendido.diferenciaReal)) return r2(num(tendido.diferenciaReal));
  return escrito(tendido.metros) ? diferenciaCalculada(tendido, trazos) : null;
}

/** Resumen de todo el tendido: metros de tela, extendidos, retazo, sesgos y diferencia. */
export function resumenTendido(tendidos = [], trazos = []) {
  const suma = (f) => r2(tendidos.reduce((s, t) => s + f(t), 0));
  return {
    metros: suma((t) => num(t.metros)),
    extendidos: suma((t) => extendidosDe(t, trazos)),
    retazo: suma((t) => num(t.retazo)),
    sesgo: suma((t) => num(t.sesgo)),
    diferencia: suma((t) => sobranteFaltante(t, trazos) ?? diferenciaCalculada(t, trazos)),
  };
}

/**
 * Acumulado rollo por rollo: a medida que se tiende cada rollo se van sumando sus metros, sus metros
 * extendidos y su sobrante/faltante, hasta llegar al total de la orden.
 */
export function acumulados(tendidos = [], trazos = []) {
  return tendidos.map((_, i) => {
    const { metros, extendidos, diferencia } = resumenTendido(tendidos.slice(0, i + 1), trazos);
    return { metros, extendidos, diferencia };
  });
}

/**
 * Lee el código de un rollo escrito o escaneado:
 * "R-00012", "r12", "NB-ROLLO:12" -> rollo de pedido 12; "SOC-00003", "NB-SOC:3" -> rollo sin OC 3.
 */
export function leerCodigoRollo(texto) {
  const t = String(texto ?? '').trim().toUpperCase();
  if (!t) return null;
  let m = t.match(/^NB.ROLLO.(\d+)$/) ?? t.match(/^R\W?0*(\d+)$/);
  if (m) return { tipo: 'R', id: Number(m[1]) };
  m = t.match(/^NB.SOC.(\d+)$/) ?? t.match(/^SOC\W?0*(\d+)$/);
  if (m) return { tipo: 'SOC', id: Number(m[1]) };
  return null;
}

/** ID único de la orden de corte: OP + referencia (ej. "11954-LICRA"). */
export const codigoOrdenCorte = (op, referencia) => `${String(op ?? '').trim()}-${String(referencia ?? '').trim()}`;

/** Segundos que lleva el temporizador: lo acumulado + lo que va corriendo desde `desde` (si está corriendo). */
export function segundosTemporizador(acumulado, desde, ahora = Date.now()) {
  const extra = desde ? Math.max(0, Math.floor((ahora - new Date(desde).getTime()) / 1000)) : 0;
  return (Number(acumulado) || 0) + extra;
}

/** Tiempo mínimo del temporizador para poder guardar una orden de corte (segundos). */
export const TIEMPO_MINIMO_CORTE = 60;

/** 3725 -> "01:02:05" (horas:minutos:segundos). */
export function formatoDuracion(segundos) {
  const s = Math.max(0, Math.floor(Number(segundos) || 0));
  const dos = (n) => String(n).padStart(2, '0');
  return `${dos(Math.floor(s / 3600))}:${dos(Math.floor((s % 3600) / 60))}:${dos(s % 60)}`;
}

/** Texto para sobrante/faltante: "Sobran 16,97 m" / "Faltan 2 m" / "Exacto". */
export function textoDiferencia(dif, formato = (n) => String(n)) {
  if (dif === null || dif === undefined) return '—';
  if (dif < 0) return `Sobran ${formato(-dif)} m`;
  if (dif > 0) return `Faltan ${formato(dif)} m`;
  return 'Exacto';
}
