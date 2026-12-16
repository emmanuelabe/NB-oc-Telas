// Reportes en PDF, tamaño carta vertical: encabezado de la empresa, títulos y tablas con las mismas
// columnas que el Excel (así el PDF y el Excel de un reporte traen lo mismo).
import path from 'node:path';
import pdfmake from 'pdfmake';
import { EMPRESA, ROSA, GRIS, ROJO, MONEDA, METROS, ENTERO, FECHA, HORAS, MINUTOS, textoTiempo, aLaDerecha, leerLogo } from './comun';

// Fuente Roboto que trae pdfmake. Solo se leen archivos de esa carpeta y nada de internet.
const FUENTES = path.join(process.cwd(), 'node_modules', 'pdfmake', 'fonts', 'Roboto');
pdfmake.setFonts({
  Roboto: {
    normal: path.join(FUENTES, 'Roboto-Regular.ttf'),
    bold: path.join(FUENTES, 'Roboto-Medium.ttf'),
    italics: path.join(FUENTES, 'Roboto-Italic.ttf'),
    bolditalics: path.join(FUENTES, 'Roboto-MediumItalic.ttf'),
  },
});
pdfmake.setLocalAccessPolicy((archivo) => path.resolve(archivo).startsWith(FUENTES));
pdfmake.setUrlAccessPolicy(() => false);

/** Color de Excel (ARGB) a color de PDF (#RRGGBB). */
export const color = (argb) => `#${String(argb).slice(-6)}`;

// Hoja carta (612 × 792 puntos) con márgenes de 1 cm.
const MARGEN = 28;
export const ANCHO_UTIL = 612 - MARGEN * 2;
const RELLENO = 3; // espacio a cada lado del texto en las celdas
const LETRA = 8.5; // letra de las tablas (la del Excel impreso queda de un tamaño parecido)

const metros = new Intl.NumberFormat('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pesos = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });
const numero = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });
const dos = (n) => String(n).padStart(2, '0');

/** Valor de una celda como texto, con el mismo formato de la columna en Excel. */
function texto(v, formato) {
  if (v === null || v === undefined || v === '') return '';
  if (v instanceof Date) return `${dos(v.getUTCDate())}/${dos(v.getUTCMonth() + 1)}/${v.getUTCFullYear()}`;
  if (typeof v === 'number') {
    if (formato === MONEDA) return `$${pesos.format(v)}`;
    if (formato === METROS) return metros.format(v);
    if (formato === ENTERO) return String(Math.round(v));
    if (formato === HORAS || formato === MINUTOS) return textoTiempo(v, formato);
    return numero.format(v);
  }
  return String(v);
}

/** Partes de una celda: [{ texto, tamano, negrita, color }] (las de varias líneas traen una por tramo). */
function tramos(v, columna, { colorTexto, negrita } = {}) {
  if (v && v.richText) {
    return v.richText.map((r, k) => ({
      texto: r.text,
      tamano: r.font?.size && r.font.size < 10 ? LETRA - 1 : LETRA,
      negrita: Boolean(r.font?.bold) || Boolean(negrita && !k),
      color: k === 0 && colorTexto ? colorTexto : r.font?.color?.argb ? color(r.font.color.argb) : undefined,
    }));
  }
  return [{ texto: texto(v, columna.formato), tamano: LETRA, negrita: Boolean(negrita), color: colorTexto }];
}

/**
 * Celda de la tabla: texto simple, o varias líneas (primera en negrita, las demás en gris y más
 * pequeñas). Las columnas fijas (números, fechas, códigos) no se parten en dos líneas.
 */
function celda(partes, columna, fija) {
  return {
    text: partes.map((t) => ({ text: t.texto, fontSize: t.tamano, bold: t.negrita, color: t.color })),
    alignment: aLaDerecha(columna) ? 'right' : 'left',
    noWrap: fija,
  };
}

// Ancho aproximado de un texto en Roboto (en puntos), para que los números y fechas quepan enteros.
const ANCHO_LETRA = (c) =>
  /[0-9$]/.test(c) ? 0.562 : /[.,:;' ]/.test(c) ? 0.26 : /[/()-]/.test(c) ? 0.36 : /[A-ZÁÉÍÓÚÑ]/.test(c) ? 0.66 : 0.53;
const anchoTexto = (t, tamano, negrita) => [...t].reduce((a, c) => a + ANCHO_LETRA(c), 0) * tamano * (negrita ? 1.05 : 1);
/** Ancho de la línea más larga de una celda. */
function anchoCelda(partes) {
  let mayor = 0;
  let actual = 0;
  for (const t of partes) {
    t.texto.split('\n').forEach((linea, k) => {
      if (k) {
        mayor = Math.max(mayor, actual);
        actual = 0;
      }
      actual += anchoTexto(linea, t.tamano, t.negrita);
    });
  }
  return Math.max(mayor, actual);
}

/**
 * Tabla con las columnas del reporte: { clave, titulo, ancho, formato?, valor?, color?, fijo? }. Las
 * columnas de números y fechas (y las marcadas fijo) toman lo que ocupa su dato; las demás se reparten
 * el resto según su ancho en Excel. Los títulos se repiten en cada página.
 */
export function tablaPdf({ columnas, filas, totales, rojo, vacio = 'No hay datos.', ancho = ANCHO_UTIL }) {
  const TITULO = LETRA - 0.5;
  const fijas = columnas.map((c) => Boolean(c.fijo || c.formato));
  const filasPdf = filas.map((f) => {
    const enRojo = rojo?.(f);
    return columnas.map((c) => {
      const propio = c.color?.(f);
      return tramos(c.valor ? c.valor(f) : f[c.clave], c, { colorTexto: enRojo ? color(ROJO) : propio ? color(propio) : undefined });
    });
  });
  const total = filas.length && totales ? columnas.map((c, i) => tramos(totales[c.clave] ?? (i === 0 ? 'Total' : ''), c, { negrita: true })) : null;

  // Anchos: las columnas fijas, lo que ocupa su dato más largo (o la palabra más larga del título);
  // el resto de la hoja se reparte entre las demás según su ancho en Excel.
  const disponible = ancho - columnas.length * (RELLENO * 2 + 0.5);
  const anchos = columnas.map((c, k) => {
    if (!fijas[k]) return null;
    // El título se puede partir entre palabras, pero en pocas líneas (una por cada ~40 puntos de texto).
    const todo = anchoTexto(c.titulo, TITULO, true);
    const titulo = Math.max(todo / Math.ceil(todo / 40), ...c.titulo.split(/\s+/).map((p) => anchoTexto(p, TITULO, true)));
    const datos = [...filasPdf, ...(total ? [total] : [])].map((f) => anchoCelda(f[k]));
    return Math.ceil(Math.max(titulo, ...datos) + 1);
  });
  // Ninguna columna queda más angosta que su palabra más larga (así no se parte una palabra en dos).
  const palabras = (partes) => Math.max(0, ...partes.flatMap((t) => t.texto.split(/\s+/).map((p) => anchoTexto(p, t.tamano, t.negrita))));
  const minimo = (c, k) =>
    Math.ceil(Math.max(28, palabras([{ texto: c.titulo, tamano: TITULO, negrita: true }]), ...[...filasPdf, ...(total ? [total] : [])].map((f) => palabras(f[k]))) + 1);
  let resto = disponible - anchos.reduce((s, a) => s + (a ?? 0), 0);
  let pendientes = columnas.map((_, k) => k).filter((k) => !fijas[k]);
  while (pendientes.length) {
    const suma = pendientes.reduce((s, k) => s + columnas[k].ancho, 0);
    const parte = (k) => (resto * columnas[k].ancho) / suma;
    const angostas = pendientes.filter((k) => parte(k) < minimo(columnas[k], k));
    if (!angostas.length) {
      pendientes.forEach((k) => (anchos[k] = parte(k)));
      break;
    }
    for (const k of angostas) {
      anchos[k] = minimo(columnas[k], k);
      resto -= anchos[k];
    }
    pendientes = pendientes.filter((k) => !angostas.includes(k));
  }

  const cuerpo = [
    columnas.map((c) => ({ text: c.titulo, bold: true, color: '#FFFFFF', fontSize: TITULO, alignment: aLaDerecha(c) ? 'right' : 'left' })),
    ...filasPdf.map((f) => f.map((partes, k) => celda(partes, columnas[k], fijas[k]))),
  ];
  if (!filas.length) {
    cuerpo.push([{ text: vacio, colSpan: columnas.length, italics: true, color: color(GRIS) }, ...columnas.slice(1).map(() => ({}))]);
  } else if (total) {
    cuerpo.push(total.map((partes, k) => celda(partes, columnas[k], fijas[k])));
  }
  const conTotales = Boolean(filas.length && totales);
  return {
    table: { headerRows: 1, keepWithHeaderRows: 1, dontBreakRows: true, widths: anchos, body: cuerpo },
    fontSize: LETRA,
    layout: {
      hLineWidth: (i, nodo) => (i === 0 || i === 1 ? 0 : conTotales && i === nodo.table.body.length - 1 ? 1 : 0.5),
      hLineColor: (i, nodo) => (conTotales && i === nodo.table.body.length - 1 ? color(ROSA) : '#D9D9D9'),
      vLineWidth: () => 0,
      fillColor: (i, nodo) => (i === 0 ? color(ROSA) : conTotales && i === nodo.table.body.length - 1 ? null : i % 2 === 0 ? '#FDF0F7' : null),
      paddingLeft: () => RELLENO,
      paddingRight: () => RELLENO,
      paddingTop: () => 2.5,
      paddingBottom: () => 2.5,
    },
  };
}

/**
 * Encabezado del reporte: logo, datos de Dumesa, línea rosada, nombre del reporte, qué trae
 * (en rosado), una línea de datos y una nota en gris.
 */
export function encabezadoPdf({ nombreReporte, contenidoTxt, datosTxt, notaTxt, saltoAntes = false }) {
  return {
    pageBreak: saltoAntes ? 'before' : undefined,
    stack: [
      {
        columns: [
          { image: 'logo', width: 118, margin: [0, 2, 0, 0] },
          {
            width: '*',
            margin: [14, 0, 0, 0],
            stack: [
              { text: EMPRESA.nombre, bold: true, fontSize: 14, color: color(ROSA) },
              { text: `${EMPRESA.nit} · ${EMPRESA.marca}`, fontSize: 8.5, color: color(GRIS), margin: [0, 2, 0, 0] },
            ],
          },
        ],
      },
      { canvas: [{ type: 'line', x1: 0, y1: 0, x2: ANCHO_UTIL, y2: 0, lineWidth: 1.5, lineColor: color(ROSA) }], margin: [0, 8, 0, 8] },
      { text: nombreReporte.toUpperCase(), bold: true, fontSize: 13 },
      contenidoTxt ? { text: contenidoTxt, bold: true, fontSize: 10, color: color(ROSA), margin: [0, 3, 0, 0] } : null,
      datosTxt ? { text: datosTxt, fontSize: 9, margin: [0, 3, 0, 0] } : null,
      notaTxt ? { text: notaTxt, fontSize: 8.5, color: color(GRIS), margin: [0, 2, 0, 0] } : null,
    ].filter(Boolean),
    margin: [0, 0, 0, 10],
  };
}

/** Subtítulo de una sección del reporte (ej. "Rollos usados"). */
export const subtituloPdf = (texto) => ({ text: texto, bold: true, fontSize: 11, margin: [0, 12, 0, 5] });

/**
 * Arma el PDF (Buffer) en carta vertical, con el pie "Dumesa · reporte · página X de Y".
 * imagenes: otras imágenes del reporte ({ nombre: Buffer JPG o PNG }), además del logo.
 */
export async function generarPdf({ nombreReporte, asunto, pie, contenido, imagenes = {} }) {
  const logo = await leerLogo();
  const definicion = {
    pageSize: 'LETTER',
    pageOrientation: 'portrait',
    pageMargins: [MARGEN, MARGEN, MARGEN, MARGEN + 12],
    // Un subtítulo marcado (headlineLevel 1) que cae al final de la hoja pasa a la siguiente con su tabla.
    pageBreakBefore: (nodo) => nodo.headlineLevel === 1 && nodo.startPosition.top > 792 - MARGEN - 140,
    info: { title: nombreReporte, subject: asunto, author: EMPRESA.nombre, creator: EMPRESA.nombre },
    defaultStyle: { font: 'Roboto', fontSize: 9, lineHeight: 1.1 },
    images: logo ? { ...imagenes, logo } : { ...imagenes },
    content: logo ? contenido : quitarLogo(contenido),
    footer: (pagina, paginas) => ({
      margin: [MARGEN, 14, MARGEN, 0],
      columns: [
        { text: `${EMPRESA.nombre} · ${nombreReporte}${pie ? ` · ${pie}` : ''}`, fontSize: 7.5, color: color(GRIS) },
        { text: `Página ${pagina} de ${paginas}`, alignment: 'right', fontSize: 7.5, color: color(GRIS), width: 90 },
      ],
    }),
  };
  return Buffer.from(await pdfmake.createPdf(definicion).getBuffer());
}

/** Sin el archivo del logo, el reporte sale igual: se quita la imagen del encabezado. */
function quitarLogo(nodo) {
  if (Array.isArray(nodo)) return nodo.map(quitarLogo);
  if (nodo && typeof nodo === 'object') {
    if (nodo.image === 'logo') return { text: '' };
    return Object.fromEntries(Object.entries(nodo).map(([k, v]) => [k, quitarLogo(v)]));
  }
  return nodo;
}
