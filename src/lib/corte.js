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

/** Sobrante (negativo) o faltante (positivo) de una tela. */
export function sobranteFaltante(tendido, trazos = []) {
  if (tendido.metros === '' || tendido.metros === null || tendido.metros === undefined) return null;
  return r2(metrosExtendidos(tendido.capas, trazos) + num(tendido.retazo) + num(tendido.sesgo) - num(tendido.metros));
}

/** Resumen de todo el tendido: metros de tela, extendidos, retazo, sesgos y diferencia. */
export function resumenTendido(tendidos = [], trazos = []) {
  const suma = (f) => r2(tendidos.reduce((s, t) => s + f(t), 0));
  const metros = suma((t) => num(t.metros));
  const extendidos = suma((t) => metrosExtendidos(t.capas, trazos));
  const retazo = suma((t) => num(t.retazo));
  const sesgo = suma((t) => num(t.sesgo));
  return { metros, extendidos, retazo, sesgo, diferencia: r2(extendidos + retazo + sesgo - metros) };
}

/**
 * Acumulado rollo por rollo: a medida que se tiende cada rollo se van sumando sus metros, sus metros
 * extendidos y su sobrante/faltante, hasta llegar al total de la orden.
 */
export function acumulados(tendidos = [], trazos = []) {
  let metros = 0;
  let extendidos = 0;
  let retazo = 0;
  return tendidos.map((t) => {
    metros += num(t.metros);
    extendidos += metrosExtendidos(t.capas, trazos);
    retazo += num(t.retazo) + num(t.sesgo);
    return { metros: r2(metros), extendidos: r2(extendidos), diferencia: r2(extendidos + retazo - metros) };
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
