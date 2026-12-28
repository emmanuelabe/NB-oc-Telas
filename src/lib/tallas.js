// Tallas de la hoja de corte de una orden de trabajo: la proporción de la ficha, la real y cuántas
// prendas salieron de cada talla. Lo usan el formulario, la ficha, la hoja y los reportes.
//
// - Proporción real: si el encargado de cortes no la escribe, es porque salió la de la ficha.
// - Total de prendas: el que escribe el encargado; si no, el de la tabla de prendas por tela; si
//   tampoco la llenaron, el de la proporción (cuando viene en prendas, ej. 40, 60, 80).
import { TALLAS_CORTE, totalesPorTalla } from './corte';
import { claveTalla } from './cambios-ficha';
import { leerNumero } from './numeros';
import { normal } from './stock-tela';

const texto = (v) => String(v ?? '').trim();
const orden = (t) => TALLAS_CORTE.indexOf(t) + 1 || TALLAS_CORTE.length + 1;

/**
 * Prendas que dice una celda de proporción: "40" → 40; "BEIGE 40 / NEGRO 20" → 60; vacía → 0.
 * null si no son prendas sino una relación ("1/2", "1 1/2", "0,5") o un texto.
 */
function prendasEscritas(celda) {
  const t = texto(celda);
  if (!t) return 0;
  if (/\d\s*\/\s*\d|[½¼¾]/.test(t)) return null;
  const numeros = (t.match(/\d+(?:[.,]\d+)*/g) ?? []).map(leerNumero);
  if (!numeros.length || numeros.some((n) => !Number.isInteger(n))) return null;
  return numeros.reduce((s, n) => s + n, 0);
}

/**
 * Proporciones en prendas, o null si son una relación entre tallas: Diseño a veces escribe las prendas
 * (40, 60, 80) y a veces cuántas veces va la talla en el trazo (1/2, 1, 2), que no dice cuántas salen.
 */
export function proporcionEnPrendas(celdas) {
  const prendas = celdas.map(prendasEscritas);
  return prendas.includes(null) || Math.max(0, ...prendas) < 10 ? null : prendas;
}

/**
 * Prendas por talla de la tabla "tela, color y talla". Los colores de una misma tela se suman; si la
 * prenda lleva varias telas (la principal y el forro) son las mismas prendas y no se cuentan dos veces.
 */
export function prendasPorTalla(colores = []) {
  const porTela = new Map();
  for (const c of colores) {
    const k = normal(c.tela);
    porTela.set(k, [...(porTela.get(k) ?? []), c]);
  }
  const totales = [...porTela.values()].map((filas) => totalesPorTalla(filas).porTalla);
  const porTalla = Object.fromEntries(TALLAS_CORTE.map((t) => [t, Math.max(0, ...totales.map((x) => x[t]))]));
  return { porTalla, total: Object.values(porTalla).reduce((s, n) => s + n, 0) };
}

/**
 * Tallas de la hoja de corte. tallas: las de la ficha [{ talla, proporcion, real, totalReal }]; null en
 * las hojas viejas que no son de una orden de trabajo (ahí solo cuenta la tabla de prendas).
 * → { filas: [{ talla, proporcion, real, realFinal, escrito, sugerido, total }], porTalla, total, origen }
 * total: null si no se sabe cuántas prendas salieron. origen de lo sugerido: 'PRENDAS', 'PROPORCION' o null.
 */
export function tallasDeHoja(tallas, colores = []) {
  const cortadas = tallas ? prendasPorTalla(colores) : totalesPorTalla(colores);
  const deFicha = (Array.isArray(tallas) ? tallas : []).filter((t) => claveTalla(t?.talla));
  const nombres = [
    ...new Set([...deFicha.map((t) => claveTalla(t.talla)), ...TALLAS_CORTE.filter((t) => cortadas.porTalla[t] > 0)]),
  ].sort((a, b) => orden(a) - orden(b));
  const datos = nombres.map((talla) => {
    const f = deFicha.find((t) => claveTalla(t.talla) === talla) ?? {};
    const real = texto(f.real);
    const proporcion = texto(f.proporcion);
    return { talla, proporcion, real, realFinal: real || proporcion, escrito: texto(f.totalReal) === '' ? null : Number(f.totalReal) };
  });
  const prendas = cortadas.total > 0 ? datos.map((f) => cortadas.porTalla[f.talla] ?? 0) : proporcionEnPrendas(datos.map((f) => f.realFinal));
  const filas = datos.map((f, i) => {
    const sugerido = prendas ? prendas[i] : null;
    return { ...f, sugerido, total: f.escrito ?? sugerido };
  });
  const sabe = filas.some((f) => f.total !== null);
  return {
    filas,
    porTalla: { ...Object.fromEntries(TALLAS_CORTE.map((t) => [t, 0])), ...Object.fromEntries(filas.map((f) => [f.talla, f.total ?? 0])) },
    total: sabe ? filas.reduce((s, f) => s + (f.total ?? 0), 0) : null,
    origen: cortadas.total > 0 ? 'PRENDAS' : prendas ? 'PROPORCION' : null,
    // Suma de la tabla de prendas (sin lo escrito a mano).
    totalTabla: cortadas.total,
  };
}

/**
 * Prendas que salieron con una tela (para el promedio real por prenda). anotadas: las de sus filas en la
 * tabla de prendas. Si esa tela va en todas las prendas (o no se llenó), vale el total real de la hoja.
 */
export const prendasDeTela = (hoja, anotadas, variosColores = false) => {
  if (anotadas > 0) return anotadas === hoja.totalTabla ? hoja.total ?? anotadas : anotadas;
  return variosColores ? 0 : hoja.total ?? 0;
};
