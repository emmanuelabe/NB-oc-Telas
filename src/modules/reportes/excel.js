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
  const hoja = libro.addWorksheet(nombre, {
    views: [{ state: 'frozen', ySplit: FILA_ENCABEZADO, showGridLines: false }],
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
  hoja.pageSetup.printTitlesRow = `${FILA_ENCABEZADO}:${FILA_ENCABEZADO}`;
  hoja.columns = columnas.map((c) => ({ key: c.clave, width: c.ancho, style: c.formato ? { numFmt: c.formato } : {} }));

  // Encabezado: logo de Nauty Blue, datos de Dumesa, nombre del reporte, qué trae la hoja y los datos.
  hoja.getRow(1).height = 40;
  if (logo !== undefined) hoja.addImage(logo, { tl: { col: 0, row: 0.15 }, ext: { width: 170, height: 40 }, editAs: 'absolute' });
  const ultima = columnas.length;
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

  // Alto de una fila según su celda más alta (Excel no lo calcula solo con varias líneas).
  // Cada línea se parte según el ancho de la columna; la negrita (10) ocupa más que el gris (9).
  const partes = (texto, cabe) => Math.max(1, Math.ceil(texto.length / Math.max(4, cabe)));
  const altoTexto = (texto, cabe, alto) => texto.split('\n').reduce((a, l) => a + partes(l, cabe) * alto, 0);

  // Títulos de las columnas: la fila crece si un título largo ocupa varias líneas.
  const encabezado = hoja.getRow(FILA_ENCABEZADO);
  encabezado.values = columnas.map((c) => c.titulo);
  encabezado.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
  encabezado.height = Math.max(30, ...columnas.map((c) => altoTexto(c.titulo, c.ancho * 0.9, 13) + 4));
  encabezado.eachCell((celda, n) => {
    celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ROSA } };
    celda.alignment = { vertical: 'middle', wrapText: true, horizontal: aLaDerecha(columnas[n - 1]) ? 'right' : 'left' };
  });
  const altoCelda = (v, c) => {
    if (v && v.richText) {
      return v.richText
        .map((r) => r.text.replace(/^\n/, ''))
        .reduce((alto, t, k) => alto + altoTexto(t, c.ancho * (k ? 1.2 : 1), k ? 11.6 : 12.5), 0);
    }
    return typeof v === 'string' ? altoTexto(v, c.ancho * 1.05, 12.5) : 12.5;
  };
  // Color de una celda (en las de varias líneas, solo la primera).
  const pintar = (celda, argb) => {
    const v = celda.value;
    if (v && v.richText) celda.value = { richText: v.richText.map((r, k) => (k ? r : { ...r, font: { ...r.font, color: { argb } } })) };
    else celda.font = { ...(celda.font ?? {}), size: 10, color: { argb } };
  };

  const borde = { bottom: { style: 'hair', color: { argb: 'FFD9D9D9' } } };
  filas.forEach((f, i) => {
    const fila = hoja.addRow(columnas.map((c) => valorExcel(c.valor ? c.valor(f) : f[c.clave] ?? null, c.formato)));
    fila.height = Math.max(16, ...columnas.map((c, k) => altoCelda(fila.getCell(k + 1).value, c))) + 4;
    fila.eachCell({ includeEmpty: true }, (celda, n) => {
      celda.border = borde;
      celda.alignment = { vertical: 'top', wrapText: true, ...(aLaDerecha(columnas[n - 1]) ? { horizontal: 'right' } : {}) };
      if (!celda.font?.size) celda.font = { ...(celda.font ?? {}), size: 10 };
      if (i % 2) celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFDF0F7' } };
    });
    // Lo devuelto sale en rojo; algunas columnas tienen su propio color (ej. el estado del rollo).
    if (rojo?.(f)) fila.eachCell((celda) => pintar(celda, ROJO));
    columnas.forEach((c, k) => {
      const color = c.color?.(f);
      if (color) pintar(fila.getCell(k + 1), color);
    });
  });
  if (!filas.length) {
    hoja.addRow([vacio]);
  } else {
    if (filtro) hoja.autoFilter = { from: { row: FILA_ENCABEZADO, column: 1 }, to: { row: FILA_ENCABEZADO + filas.length, column: ultima } };
    if (totales) {
      const fila = hoja.addRow(columnas.map((c, i) => valorExcel(totales[c.clave] ?? (i === 0 ? 'Total' : null), c.formato)));
      fila.font = { bold: true, size: 10 };
      fila.height = Math.max(16, ...columnas.map((c, k) => altoCelda(fila.getCell(k + 1).value, c))) + 4;
      fila.eachCell({ includeEmpty: true }, (celda, n) => {
        celda.border = { top: { style: 'thin', color: { argb: ROSA } } };
        celda.alignment = { vertical: 'top', wrapText: true, ...(aLaDerecha(columnas[n - 1]) ? { horizontal: 'right' } : {}) };
      });
    }
  }
  return hoja;
}
