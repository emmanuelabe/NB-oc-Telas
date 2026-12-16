// Hojas de Excel de los reportes: encabezado de la empresa, título del reporte, una tabla y sus totales.
// Se imprimen verticales en tamaño carta, a lo ancho de la hoja.
import ExcelJS from 'exceljs';
import { EMPRESA, ROSA, GRIS, ROJO, aLaDerecha, leerLogo, valorExcel } from './comun';

const FILA_ENCABEZADO = 10; // fila de los títulos de las columnas (arriba va el encabezado de la empresa)

/** Libro nuevo con los datos del reporte y el logo cargado (logo: id de la imagen, o undefined). */
export async function nuevoLibro(nombreReporte, asunto) {
  const libro = new ExcelJS.Workbook();
  libro.creator = EMPRESA.nombre;
  libro.created = new Date();
  libro.title = nombreReporte;
  libro.subject = asunto;
  const buffer = await leerLogo();
  const logo = buffer ? libro.addImage({ buffer, extension: 'png' }) : undefined;
  return { libro, logo };
}

/** El libro como Buffer, listo para descargar. */
export const bufferDeLibro = async (libro) => Buffer.from(await libro.xlsx.writeBuffer());

/** Hoja nueva, carta vertical a lo ancho, con el pie de página del reporte. */
function hojaNueva(libro, { nombre, nombreReporte, titulo, congelar = null }) {
  return libro.addWorksheet(nombre, {
    views: [congelar ? { state: 'frozen', ySplit: congelar, showGridLines: false } : { showGridLines: false }],
    pageSetup: {
      orientation: 'portrait',
      paperSize: 1, // carta
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.55, header: 0.2, footer: 0.25 },
    },
    headerFooter: { oddFooter: `&L&8${EMPRESA.nombre} · ${nombreReporte} · ${titulo}&R&8Página &P de &N` },
  });
}

/** Encabezado (filas 1 a 9): logo de Nauty Blue, datos de Dumesa, nombre del reporte, qué trae la hoja y los datos. */
function encabezado(hoja, { logo, nombreReporte, contenidoTxt, datosTxt, notaTxt }, ultima) {
  hoja.getRow(1).height = 40;
  if (logo !== undefined) hoja.addImage(logo, { tl: { col: 0, row: 0.15 }, ext: { width: 170, height: 40 }, editAs: 'absolute' });
  const linea = (fila, valor, font, alto) => {
    hoja.mergeCells(fila, 1, fila, ultima);
    const celda = hoja.getCell(fila, 1);
    celda.value = valor;
    celda.font = font;
    celda.alignment = { vertical: 'middle' };
    if (alto) hoja.getRow(fila).height = alto;
  };
  linea(2, EMPRESA.nombre, { bold: true, size: 16, color: { argb: ROSA } }, 22);
  linea(3, `${EMPRESA.nit} · ${EMPRESA.marca}`, { size: 10, color: { argb: GRIS } });
  linea(5, nombreReporte.toUpperCase(), { bold: true, size: 15 }, 24);
  linea(6, contenidoTxt, { bold: true, size: 11, color: { argb: ROSA } }, 18);
  linea(7, datosTxt ?? '', { size: 10 });
  linea(8, notaTxt ?? '', { size: 10, color: { argb: GRIS } });
  hoja.getRow(9).height = 6;
  for (let c = 1; c <= ultima; c++) hoja.getCell(4, c).border = { bottom: { style: 'medium', color: { argb: ROSA } } };
}

/**
 * Escribe una tabla desde la fila `inicio`: títulos de las columnas, filas y totales. Las columnas de
 * la hoja deben tener ya su ancho. Devuelve { siguiente, filas } (siguiente fila libre y cuántas filas puso).
 * anchos: ancho de cada columna de la hoja (para calcular el alto de las filas).
 */
function escribirTabla(hoja, inicio, { columnas, filas, totales, rojo, vacio = 'No hay datos.' }, anchos) {
  // Alto de una fila según su celda más alta (Excel no lo calcula solo con varias líneas).
  // Cada línea se parte según el ancho de la columna; la negrita (10) ocupa más que el gris (9).
  const partes = (texto, cabe) => Math.max(1, Math.ceil(texto.length / Math.max(4, cabe)));
  const altoTexto = (texto, cabe, alto) => texto.split('\n').reduce((a, l) => a + partes(l, cabe) * alto, 0);
  const ancho = (k) => anchos[k] ?? columnas[k].ancho;

  // Títulos de las columnas: la fila crece si un título largo ocupa varias líneas.
  const cabeza = hoja.getRow(inicio);
  columnas.forEach((c, k) => (cabeza.getCell(k + 1).value = c.titulo));
  cabeza.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
  cabeza.height = Math.max(30, ...columnas.map((c, k) => altoTexto(c.titulo, ancho(k) * 0.9, 13) + 4));
  columnas.forEach((c, k) => {
    const celda = cabeza.getCell(k + 1);
    celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ROSA } };
    celda.alignment = { vertical: 'middle', wrapText: true, horizontal: aLaDerecha(c) ? 'right' : 'left' };
  });
  const altoCelda = (v, k) => {
    if (v && v.richText) {
      return v.richText
        .map((r) => r.text.replace(/^\n/, ''))
        .reduce((alto, t, j) => alto + altoTexto(t, ancho(k) * (j ? 1.2 : 1), j ? 11.6 : 12.5), 0);
    }
    return typeof v === 'string' ? altoTexto(v, ancho(k) * 1.05, 12.5) : 12.5;
  };
  // Color de una celda (en las de varias líneas, solo la primera).
  const pintar = (celda, argb) => {
    const v = celda.value;
    if (v && v.richText) celda.value = { richText: v.richText.map((r, k) => (k ? r : { ...r, font: { ...r.font, color: { argb } } })) };
    else celda.font = { ...(celda.font ?? {}), size: 10, color: { argb } };
  };
  const ponerFila = (n, valores) => {
    const fila = hoja.getRow(n);
    valores.forEach((v, k) => {
      const celda = fila.getCell(k + 1);
      celda.value = valorExcel(v, columnas[k].formato);
      if (columnas[k].formato) celda.numFmt = columnas[k].formato;
    });
    fila.height = Math.max(16, ...valores.map((_, k) => altoCelda(fila.getCell(k + 1).value, k))) + 4;
    return fila;
  };

  const borde = { bottom: { style: 'hair', color: { argb: 'FFD9D9D9' } } };
  let n = inicio + 1;
  filas.forEach((f, i) => {
    const fila = ponerFila(n++, columnas.map((c) => (c.valor ? c.valor(f) : f[c.clave] ?? null)));
    columnas.forEach((c, k) => {
      const celda = fila.getCell(k + 1);
      celda.border = borde;
      celda.alignment = { vertical: 'top', wrapText: true, ...(aLaDerecha(c) ? { horizontal: 'right' } : {}) };
      if (!celda.font?.size) celda.font = { ...(celda.font ?? {}), size: 10 };
      if (i % 2) celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFDF0F7' } };
    });
    // Lo devuelto sale en rojo; algunas columnas tienen su propio color (ej. el estado del rollo).
    if (rojo?.(f)) columnas.forEach((_, k) => pintar(fila.getCell(k + 1), ROJO));
    columnas.forEach((c, k) => {
      const color = c.color?.(f);
      if (color) pintar(fila.getCell(k + 1), color);
    });
  });
  if (!filas.length) {
    hoja.getCell(n++, 1).value = vacio;
  } else if (totales) {
    const fila = ponerFila(n++, columnas.map((c, i) => totales[c.clave] ?? (i === 0 ? 'Total' : null)));
    columnas.forEach((c, k) => {
      const celda = fila.getCell(k + 1);
      celda.font = { bold: true, size: 10 };
      celda.border = { top: { style: 'thin', color: { argb: ROSA } } };
      celda.alignment = { vertical: 'top', wrapText: true, ...(aLaDerecha(c) ? { horizontal: 'right' } : {}) };
    });
  }
  return { siguiente: n, filas: filas.length };
}

/**
 * Hoja con el encabezado de la empresa (logo, nombre, NIT), el nombre del reporte, qué trae la hoja,
 * una línea de datos (periodo, orden…) y una nota en gris; luego los títulos de las columnas, las
 * filas y una fila de totales.
 * Cada columna: { clave, titulo, ancho, formato?, valor?: (fila) => celda, color?: (fila) => argb }.
 */
export function agregarHoja(
  libro,
  { nombre, logo, nombreReporte, titulo, contenidoTxt, datosTxt, notaTxt, columnas, filas, totales, rojo, vacio = 'No hay datos.', filtro = true },
) {
  const hoja = hojaNueva(libro, { nombre, nombreReporte, titulo, congelar: FILA_ENCABEZADO });
  hoja.pageSetup.printTitlesRow = `${FILA_ENCABEZADO}:${FILA_ENCABEZADO}`;
  hoja.columns = columnas.map((c) => ({ key: c.clave, width: c.ancho, style: c.formato ? { numFmt: c.formato } : {} }));
  encabezado(hoja, { logo, nombreReporte, contenidoTxt, datosTxt, notaTxt }, columnas.length);
  const r = escribirTabla(hoja, FILA_ENCABEZADO, { columnas, filas, totales, rojo, vacio }, columnas.map((c) => c.ancho));
  if (filtro && r.filas) hoja.autoFilter = { from: { row: FILA_ENCABEZADO, column: 1 }, to: { row: FILA_ENCABEZADO + r.filas, column: columnas.length } };
  return hoja;
}

/**
 * Hoja con varias tablas, una debajo de la otra, cada una con su subtítulo (ej. el resumen de un
 * reporte). bloques: [{ titulo, columnas, filas, totales?, vacio? }]. El ancho de cada columna de la
 * hoja es el mayor que pida cualquiera de las tablas en esa posición.
 */
export function agregarHojaBloques(libro, { nombre, logo, nombreReporte, titulo, contenidoTxt, datosTxt, notaTxt, bloques }) {
  const hoja = hojaNueva(libro, { nombre, nombreReporte, titulo });
  const total = Math.max(...bloques.map((b) => b.columnas.length));
  const anchos = Array.from({ length: total }, (_, k) => Math.max(...bloques.map((b) => b.columnas[k]?.ancho ?? 0)));
  hoja.columns = anchos.map((width) => ({ width }));
  encabezado(hoja, { logo, nombreReporte, contenidoTxt, datosTxt, notaTxt }, total);
  let fila = FILA_ENCABEZADO;
  for (const b of bloques) {
    const sub = hoja.getCell(fila, 1);
    sub.value = b.titulo;
    sub.font = { bold: true, size: 12, color: { argb: ROSA } };
    hoja.getRow(fila).height = 20;
    fila = escribirTabla(hoja, fila + 1, b, anchos).siguiente + 1;
  }
  return hoja;
}
