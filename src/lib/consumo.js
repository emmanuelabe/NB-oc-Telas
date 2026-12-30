// Consumo de telas e insumos para saber qué comprar. No consulta la base de datos.
import { leerNumero } from './numeros';
import { claveTalla } from './cambios-ficha';
import { INSUMOS_FIJOS } from './costos';
import { normal } from './stock-tela';

/** Cada cuánto se hace la compra. */
export const PERIODOS = {
  quincena: { nombre: 'Quincenal', dias: 15, texto: 'los últimos 15 días' },
  mes: { nombre: 'Mensual', dias: 30, texto: 'los últimos 30 días' },
};

export const r2 = (n) => Math.round(n * 100) / 100;

/** "45 cm" → { n: 0.45, unidad: 'm' }; "2" o "2 und" → { n: 2, unidad: 'und' }; null si no se entiende. */
export function cantidadConUnidad(texto) {
  const m = String(texto ?? '').trim().match(/^(\d+(?:[.,]\d+)?)\s*([a-z]*)\.?$/i);
  const n = m ? leerNumero(m[1]) : null;
  if (n === null || Number.isNaN(n)) return null;
  const u = m[2].toLowerCase();
  if (!u || /^(u|un|und|unds|unid|unidad|unidades)$/.test(u)) return { n, unidad: 'und' };
  if (/^(cm|cms|centimetros?)$/.test(u)) return { n: n / 100, unidad: 'm' };
  if (/^(mm|milimetros?)$/.test(u)) return { n: n / 1000, unidad: 'm' };
  if (/^(m|mt|mts|mtrs|metros?)$/.test(u)) return { n, unidad: 'm' };
  return null;
}

/**
 * Lo que gasta una orden de cada insumo de su ficha: [{ nombre, unidad, total }]. Si la ficha trae la medida
 * de cada talla se usa esa; si no, la cantidad por prenda. total: null si la ficha no dice cuánto lleva.
 */
export function insumosDeOrden(insumos, porTalla, prendas) {
  const letras = (t) => normal(t).replace(/[^A-Z0-9]/g, '');
  const deFicha = (Array.isArray(insumos) ? insumos : []).filter((i) => normal(i?.insumo)).map((i) => {
    const nombre = normal([i.insumo, i.medida].filter(Boolean).join(' '));
    const general = cantidadConUnidad(i.cantidad);
    const medidas = Object.fromEntries(Object.entries(i.medidas ?? {}).map(([t, v]) => [claveTalla(t), cantidadConUnidad(v)]));
    const unidad = general?.unidad ?? Object.values(medidas).find(Boolean)?.unidad ?? 'und';
    let total = 0;
    let contadas = 0;
    for (const [talla, n] of Object.entries(porTalla)) {
      if (!n) continue;
      const c = medidas[talla]?.unidad === unidad ? medidas[talla] : general;
      if (!c) return { nombre, unidad, total: null };
      total += c.n * n;
      contadas += n;
    }
    if (contadas < prendas && !general) return { nombre, unidad, total: null };
    return { nombre, unidad, total: total + Math.max(0, prendas - contadas) * (general?.n ?? 0) };
  });
  // Los que lleva toda prenda según la hoja de costos, si la ficha no los trae.
  const fijos = INSUMOS_FIJOS.filter((x) => !deFicha.some((i) => letras(i.nombre).startsWith(letras(x.descripcion))))
    .map((x) => ({ nombre: normal(x.descripcion), unidad: 'und', total: x.consumo * prendas }));
  return [...deFicha, ...fijos];
}

/**
 * Qué parte de las prendas lleva cada tela de una orden (de 0 a 1), en el orden de `telas` ([{ clave, nombre }],
 * con el mismo nombre para los colores de una misma tela):
 * - si la referencia ya se cortó con esas mismas telas, como salió en esos cortes;
 * - si no, telas distintas van juntas en la prenda (1) y los colores de una misma tela van en prendas
 *   distintas, en partes iguales (la ficha no dice cuántas de cada color).
 * cortes: [{ total, prendas: { [clave]: n } }]. Devuelve [{ parte, supuesta }].
 */
export function partePorTela(telas, cortes) {
  const claves = new Set(telas.map((t) => t.clave));
  const iguales = cortes.filter((c) => c.total > 0 && Object.keys(c.prendas).length === claves.size && Object.keys(c.prendas).every((k) => claves.has(k)));
  const total = iguales.reduce((s, c) => s + c.total, 0);
  return telas.map((t) => {
    if (total) return { parte: Math.min(1, iguales.reduce((s, c) => s + c.prendas[t.clave], 0) / total), supuesta: false };
    const colores = new Set(telas.filter((x) => x.nombre === t.nombre).map((x) => x.clave)).size;
    return { parte: 1 / colores, supuesta: colores > 1 };
  });
}

/**
 * Metros que conviene comprar para el periodo: lo que más pida entre lo gastado en el periodo anterior y lo
 * que piden las órdenes abiertas, menos lo que hay en bodega y lo que ya viene en camino. Al metro de arriba.
 */
export const porComprar = ({ gastado, piden, bodega = 0, porLlegar = 0 }) =>
  Math.max(0, Math.ceil(r2(Math.max(gastado, piden) - bodega - porLlegar)));
