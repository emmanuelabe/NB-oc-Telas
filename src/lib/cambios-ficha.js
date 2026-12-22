// Qué cambió en una ficha técnica: compara cómo estaba con cómo queda. Lo usan la página (al editar) y el
// agente de fichas (cuando Diseño vuelve a guardar el Excel). No habla con la base de datos.
import { CAMPOS_PRECIO } from './trabajo';

const TEXTOS = {
  op: 'OP',
  referencia: 'Referencia',
  fecha: 'Fecha',
  molde: 'Molde',
  plu: 'PLU',
  descripcion: 'Descripción',
  lavado: 'Lavado',
  hilos: 'Hilos',
  procesos: 'Procesos',
  marquilla: 'Marquilla',
  especificaciones: 'Especificaciones',
};
const COLUMNAS_TELA = {
  color: 'color',
  ancho: 'ancho',
  largoTrazo: 'largo de trazo',
  promedioTeorico: 'promedio teórico',
  promedioReal: 'promedio real',
  precio: 'precio',
  fechaEntrada: 'fecha de entrada',
  factura: 'factura',
};
const COLUMNAS_PRECIO = { precio: 'precio', fechaEntrada: 'fecha de entrada', factura: 'factura', nota: 'nota' };

const MAX_TEXTO = 200;
const MAX_CAMBIOS = 80;

/** Nombre de una talla para comparar: "s " y "S" son la misma. */
export const claveTalla = (t) => String(t ?? '').trim().toUpperCase();
const normal = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase();
const texto = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? '').trim());
const corto = (t) => (t.length > MAX_TEXTO ? `${t.slice(0, MAX_TEXTO)}…` : t);
const lista = (v) => (Array.isArray(v) ? v : []);

/** Empareja las filas por nombre (si un nombre se repite, en el orden en que salen): [[antes, después], …]. */
function emparejar(antes, despues, nombre) {
  const quedan = [...antes];
  const pares = despues.map((d) => {
    const i = quedan.findIndex((a) => normal(nombre(a)) === normal(nombre(d)));
    return [i < 0 ? null : quedan.splice(i, 1)[0], d];
  });
  return [...pares, ...quedan.map((a) => [a, null])];
}

function compararFilas(antes, despues, { rotulo, nombre, celdas, soloAdmin }) {
  const cambios = [];
  for (const [a, d] of emparejar(lista(antes), lista(despues), nombre)) {
    const que = `${rotulo} ${nombre(d ?? a) || 'sin nombre'}`;
    if (!a || !d) {
      cambios.push({ que, tipo: a ? 'quitada' : 'agregada', soloAdmin: Boolean(soloAdmin?.()) });
      if (!d) continue;
    }
    const de = a ? celdas(a) : {};
    const aa = celdas(d);
    for (const k of new Set([...Object.keys(de), ...Object.keys(aa)])) {
      if (texto(de[k]) !== texto(aa[k])) cambios.push({ que: `${que} · ${k}`, antes: texto(de[k]), despues: texto(aa[k]), soloAdmin: Boolean(soloAdmin?.(k)) });
    }
  }
  return cambios;
}

const conRotulos = (columnas) => (f) => Object.fromEntries(Object.entries(columnas).map(([k, r]) => [r, f[k]]));

/**
 * Lista de lo que cambió, tallas primero: [{ que, antes, despues }] o, si una fila entera entró o salió,
 * [{ que, tipo: 'agregada' | 'quitada' }]. soloAdmin: precios de las telas (Cortes no los ve).
 */
export function diferenciasFicha(antes, despues) {
  const cambios = [];
  const deA = new Map(lista(antes.tallas).map((t) => [claveTalla(t.talla), t]));
  const deD = new Map(lista(despues.tallas).map((t) => [claveTalla(t.talla), t]));
  for (const t of new Set([...deD.keys(), ...deA.keys()])) {
    const a = texto(deA.get(t)?.proporcion);
    const d = texto(deD.get(t)?.proporcion);
    if (a !== d) cambios.push({ que: `Talla ${t}`, antes: a, despues: d });
  }
  for (const [k, que] of Object.entries(TEXTOS)) {
    if (texto(antes[k]) !== texto(despues[k])) cambios.push({ que, antes: texto(antes[k]), despues: texto(despues[k]) });
  }
  const rotulosPrecio = CAMPOS_PRECIO.map((k) => COLUMNAS_TELA[k]);
  cambios.push(
    ...compararFilas(antes.telas, despues.telas, {
      rotulo: 'Tela',
      nombre: (f) => f.tela ?? '',
      celdas: conRotulos(COLUMNAS_TELA),
      soloAdmin: (k) => rotulosPrecio.includes(k),
    }),
    ...compararFilas(antes.insumos, despues.insumos, {
      rotulo: 'Insumo',
      nombre: (f) => f.insumo ?? '',
      celdas: (f) => ({ medida: f.medida, cantidad: f.cantidad, ...Object.fromEntries(Object.entries(f.medidas ?? {}).map(([t, v]) => [`talla ${t}`, v])) }),
    }),
    ...compararFilas(antes.precios, despues.precios, {
      rotulo: 'Precio de',
      nombre: (f) => f.tela ?? '',
      celdas: conRotulos(COLUMNAS_PRECIO),
      soloAdmin: () => true,
    }),
  );
  const urls = (o) => lista(o.imagenes).map((i) => `${i.tipo} ${i.url}`).sort().join('\n');
  if (urls(antes) !== urls(despues)) cambios.push({ que: 'Dibujos y muestras', tipo: 'cambiados' });
  return cambios.slice(0, MAX_CAMBIOS).map(({ soloAdmin, ...c }) => ({
    ...c,
    ...(c.tipo ? {} : { antes: corto(c.antes), despues: corto(c.despues) }),
    ...(soloAdmin ? { soloAdmin: true } : {}),
  }));
}
