// Costos de confección: valor del minuto de cada área y hoja de costos de una referencia. Se usa en el
// servidor y en el navegador (no habla con la base de datos).
//
// Valor del minuto = (lo que cuestan las personas del área al mes + los gastos del área al mes)
//                    ÷ (personas × minutos que cada una trabaja de verdad en las prendas al mes).
// Costo de un proceso por prenda = minutos-persona de la referencia ÷ prendas × valor del minuto.
import { leerNumero } from './numeros';

export const AREAS = { CONFECCION: 'Confección', CORTE: 'Corte' };

/** Gastos del mes que también se pagan con cada minuto (lo que no es tela, insumos ni sueldo de quien hace la prenda). */
export const GASTOS_GUIA = [
  'Arriendo del local',
  'Energía',
  'Agua, internet y otros servicios',
  'Supervisión, mecánico y oficios varios',
  'Mantenimiento y repuestos de máquinas',
  'Desgaste (depreciación) de máquinas',
  'Agujas, aceite, tiza y elementos de trabajo',
  'Seguros, aseo y vigilancia',
  'Parte de administración que le toca al área',
];

/** Lo que paga la empresa por cada persona además del sueldo. base: SUELDO, o AMBOS (sueldo + auxilio de transporte). */
export const APORTES = {
  cesantias: { nombre: 'Cesantías', base: 'AMBOS' },
  intereses: { nombre: 'Intereses de cesantías', base: 'AMBOS' },
  prima: { nombre: 'Prima de servicios', base: 'AMBOS' },
  vacaciones: { nombre: 'Vacaciones', base: 'SUELDO' },
  pension: { nombre: 'Pensión', base: 'SUELDO' },
  salud: { nombre: 'Salud', base: 'SUELDO' },
  arl: { nombre: 'Riesgos laborales (ARL)', base: 'SUELDO' },
  caja: { nombre: 'Caja de compensación', base: 'SUELDO' },
  senaIcbf: { nombre: 'SENA e ICBF', base: 'SUELDO' },
};

/**
 * Valores de ley de 2027 (Decretos 1985 y 1986 de 2026) para empezar. Salud, SENA e ICBF van en 0 por la
 * exoneración del artículo 114-1 del Estatuto Tributario (sueldos de menos de 10 mínimos). ARL: riesgo I,
 * el de confección de prendas en el Decreto 768 de 2022.
 */
export const PARAMETROS_INICIALES = {
  auxilio: 294254,
  dotacion: null,
  aportes: { cesantias: 8.33, intereses: 1, prima: 8.33, vacaciones: 4.17, pension: 12, salud: 0, arl: 0.522, caja: 4, senaIcbf: 0 },
  horasSemana: 42,
  aprovechamiento: null,
  areas: Object.fromEntries(
    Object.keys(AREAS).map((a) => [a, { salario: null, personas: null, gastos: GASTOS_GUIA.map((nombre) => ({ nombre, valor: null })) }]),
  ),
};
export const SALARIO_MINIMO = { anio: 2027, valor: 1927746 };

const num = (n) => (Number.isFinite(n) ? n : 0);
export const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * Valor del minuto de un área con los datos guardados:
 * { porPersona, detalle: [{ nombre, valor }], minutosMes, manoObra, gastosMes, indirecto, total, faltan: [texto] }.
 * Con algo en `faltan` el valor no es definitivo; total es null si ni siquiera se puede calcular la mano de obra.
 */
export function valorMinuto(p, area) {
  const a = p.areas[area];
  const faltan = [];
  if (!a.salario) faltan.push('el sueldo');
  if (p.dotacion === null) faltan.push('la dotación');
  if (!a.personas) faltan.push('cuántas personas trabajan en el área');
  if (!p.aprovechamiento) faltan.push('el tiempo aprovechado');
  const sinValor = a.gastos.filter((g) => g.valor === null).length;
  if (sinValor) faltan.push(sinValor === 1 ? '1 gasto del mes' : `${sinValor} gastos del mes`);

  const sueldo = num(a.salario);
  const auxilio = num(p.auxilio);
  const detalle = [
    { nombre: 'Sueldo', valor: sueldo },
    { nombre: 'Auxilio de transporte', valor: auxilio },
    ...Object.entries(APORTES)
      .filter(([k]) => num(p.aportes[k]) > 0)
      .map(([k, x]) => ({ nombre: `${x.nombre} (${String(p.aportes[k]).replace('.', ',')} %)`, valor: ((x.base === 'AMBOS' ? sueldo + auxilio : sueldo) * num(p.aportes[k])) / 100 })),
    { nombre: 'Dotación (al mes)', valor: num(p.dotacion) },
  ];
  const porPersona = detalle.reduce((s, d) => s + d.valor, 0);
  // Un mes tiene 52/12 semanas en promedio.
  const minutosPagados = (num(p.horasSemana) * 60 * 52) / 12;
  const minutosMes = (minutosPagados * num(p.aprovechamiento)) / 100;
  const gastosMes = a.gastos.reduce((s, g) => s + num(g.valor), 0);
  const manoObra = sueldo > 0 && minutosMes > 0 ? r2(porPersona / minutosMes) : null;
  const indirecto = a.personas > 0 && minutosMes > 0 ? r2(gastosMes / (a.personas * minutosMes)) : null;
  return { porPersona, detalle, minutosPagados, minutosMes, manoObra, gastosMes, indirecto, total: manoObra === null ? null : r2(manoObra + num(indirecto)), faltan };
}

// ---------- Hoja de costos ----------

/** Insumos que lleva toda prenda terminada, como en la hoja de la empresa (las fichas de Diseño no siempre los traen). */
export const INSUMOS_FIJOS = [
  { descripcion: 'PLASTIFLECHA', consumo: 1 },
  { descripcion: 'COD. BARRAS', consumo: 2 },
  { descripcion: 'ETIQUETA', consumo: 1 },
  { descripcion: 'INSTRUCCIONES DE LAVADO ESTAMPADA', consumo: 1 },
  { descripcion: 'BOLSA PLASTICA 12*16', consumo: 1 },
];

/** Procesos de la hoja, en su orden. */
export const PROCESOS_HOJA = {
  TRAZO: 'TRAZO/IMPRESIÓN',
  CORTE: 'CORTE',
  CONFECCION: 'CONFECCION',
  LAVANDERIA: 'LAVANDERIA',
  PLANCHA: 'PLANCHA',
  DISENO: 'DISEÑO',
  TERMINACION: 'TERMINACION',
};
export const SECCIONES = { materiaPrima: 'MATERIA PRIMA', insumos: 'INSUMOS', procesos: 'PROCESOS' };

export const totalFila = (f) => r2(num(f.consumo) * num(f.precio));
/** Le falta un dato: no tiene consumo, o se gasta y no tiene precio. (Consumo 0 = no lo lleva.) */
export const faltaEnFila = (f) => f.consumo === null || (f.consumo > 0 && f.precio === null);

/** { materiaPrima, insumos, procesos, prenda, orden, faltan } */
export function totalesHoja(h) {
  const t = Object.fromEntries(Object.keys(SECCIONES).map((k) => [k, r2(h[k].reduce((s, f) => s + totalFila(f), 0))]));
  const prenda = r2(t.materiaPrima + t.insumos + t.procesos);
  const faltan = Object.keys(SECCIONES).reduce((s, k) => s + h[k].filter(faltaEnFila).length, 0);
  return { ...t, prenda, orden: h.unidades ? r2(prenda * h.unidades) : null, faltan };
}

/** ¿Los valores ya son definitivos? Todo tiene precio y el valor del minuto no quedó a medias. */
export const hojaCompleta = (h) => h.materiaPrima.length > 0 && totalesHoja(h).faltan === 0 && !h.minutoIncompleto;

/** Datos de la app con que se llenó una hoja; se guardan con ella para saber después si cambiaron. */
export const datosBase = (h) => [
  ...h.materiaPrima.map((f) => ({ que: f.descripcion, consumo: f.consumo, precio: f.precio })),
  ...h.procesos.filter((f) => f.porTiempo).map((f) => ({ que: f.tipo, consumo: f.consumo, precio: f.precio })),
];

/**
 * Lo que cambió en la app después de guardar la hoja, en frases: ["CONFECCION: el consumo pasó de 2 a 3"].
 * Las hojas guardadas sin `base` se comparan con sus propios valores (sin lo que se agregó o quitó a mano).
 */
export function cambiosDeHoja(guardada, calculada) {
  const ahora = datosBase(calculada);
  const antes = guardada.base ?? datosBase(guardada);
  const frases = [];
  const comparar = (que, nombre, a, b, texto) => a !== b && frases.push(`${que}: ${nombre} pasó de ${a === null ? 'vacío' : texto(a)} a ${b === null ? 'vacío' : texto(b)}`);
  const quedan = [...antes];
  for (const f of ahora) {
    const i = quedan.findIndex((x) => x.que === f.que);
    if (i < 0) {
      if (guardada.base) frases.push(`${f.que}: antes no tenía datos y ahora sí`);
      continue;
    }
    const [a] = quedan.splice(i, 1);
    comparar(f.que, 'el consumo', a.consumo, f.consumo, escribir);
    comparar(f.que, 'el precio', a.precio, f.precio, enPesos);
  }
  return [...frases, ...(guardada.base ? quedan : []).map((f) => `${f.que}: ya no tiene datos en la app`)];
}

const formato = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 3 });
const pesos = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });
/** Número para un campo o la hoja: 0.845 -> "0,845"; null -> "". */
export const escribir = (n) => (n === null || n === undefined ? '' : formato.format(n));
export const enPesos = (n) => (n === null || n === undefined ? '—' : `$ ${pesos.format(n)}`);
/** Lo escrito en un campo -> número; vacío -> null; mal escrito -> NaN. */
export const leer = (texto) => leerNumero(texto);

/**
 * Precio de una tela escrito en la ficha: "$ 18.900" → 18900. Con varios ("18.900 / 19.500") da el
 * promedio. null si no hay ninguno.
 */
export function leerPrecio(texto) {
  const valores = String(texto ?? '')
    .split('/')
    .map((t) => t.replace(/[^\d.,]/g, '').replace(/[.,]+$/, ''))
    // "21,300": un precio no lleva tres decimales, esa coma separa los miles.
    .map((t) => leerNumero(/^\d{1,3}(,\d{3})+$/.test(t) ? t.replaceAll(',', '') : t))
    .filter((n) => Number.isFinite(n) && n > 0);
  return valores.length ? { precio: r2(valores.reduce((s, n) => s + n, 0) / valores.length), varios: valores.length > 1 } : null;
}

/** Cantidad por prenda de un insumo de la ficha, solo si es un número de unidades ("2", "2 und"). */
export function leerCantidad(texto) {
  const m = String(texto ?? '').trim().match(/^(\d+(?:[.,]\d+)?)\s*(u|un|und|unds|unid|unidad|unidades)?\.?$/i);
  return m ? leerNumero(m[1]) : null;
}

/** Parte la descripción en las líneas de la hoja de costos: tres, o más si no cabe. */
export function enLineas(texto, largo = 58) {
  const lineas = [];
  for (const parte of String(texto ?? '').split('\n')) {
    lineas.push('');
    for (const palabra of parte.trim().split(/\s+/)) {
      const junta = `${lineas.at(-1)} ${palabra}`.trim();
      if (junta.length <= largo || !lineas.at(-1)) lineas[lineas.length - 1] = junta;
      else lineas.push(palabra);
    }
  }
  while (lineas.length < 3) lineas.push('');
  return lineas;
}
