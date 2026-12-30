// Hoja de costos en Excel, con el mismo formato que usa la empresa. Los totales van con fórmulas: si
// cambian un consumo o un precio en el archivo, se calcula solo.
import ExcelJS from 'exceljs';
import { aFechaDB } from '@/lib/formato';
import { enLineas, faltaEnFila, totalFila } from '@/lib/costos';
import { leerImagen, URL_BASE } from '@/lib/uploads';
import { EMPRESA, leerLogo, paraArchivo, ROSA } from './comun';

// El signo a la izquierda de la celda, el número a la derecha y un guion cuando es cero.
const pesos = (n) => { const x = Number.isInteger(n ?? 0) ? '#,##0' : '#,##0.00'; return `_ "$"* ${x}_ ;_ "$"* -${x}_ ;_ "$"* "-"_ ;_ @_ `; };
const linea = (style) => ({ style, color: { argb: 'FF000000' } });
const FINO = linea('thin');
const BORDE = { top: FINO, left: FINO, bottom: FINO, right: FINO };
const relleno = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const LETRA = { name: 'Calibri', size: 11 };

// Dónde empieza cada columna, en los puntos de la hoja de la empresa (700 de ancho). Son muchas y
// angostas porque allá los datos de arriba y las tres tablas no comparten las mismas divisiones.
const CORTES = [0, 68, 142, 178, 211, 244, 279, 313, 381, 450, 483, 517, 585, 654, 700];
const desde = (x) => CORTES.indexOf(x) + 1;
const hasta = (x) => CORTES.indexOf(x);
// Alto de las filas del encabezado, hasta la primera línea de la descripción.
const ALTOS = [23, 20, 30, 22, 12, 20, 44, 20, 12, 20];

/** Medidas de un PNG o un JPG, para no estirarlo al ponerlo en su cuadro. */
function medidas(b) {
  if (b.readUInt32BE(0) === 0x89504e47) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  for (let i = 2; i + 9 < b.length && b[i] === 0xff; i += 2 + b.readUInt16BE(i + 2)) {
    if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(b[i + 1])) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
  }
  return [1, 1];
}

/** Esquina de una imagen: a x puntos del borde izquierdo y a y puntos de la parte de arriba de una fila (desde 0). */
function punto(x, fila, y) {
  const c = CORTES.findLastIndex((k) => k <= x);
  return { nativeCol: c, nativeColOff: Math.round((x - CORTES[c]) * 9525), nativeRow: fila, nativeRowOff: Math.round(y * 9525) };
}

export async function excelHojaCosto(h) {
  const libro = new ExcelJS.Workbook();
  libro.creator = EMPRESA.nombre;
  const hoja = libro.addWorksheet('Hoja de costos', {
    views: [{ showGridLines: false }],
    pageSetup: { orientation: 'portrait', paperSize: 1, fitToPage: true, fitToWidth: 1, fitToHeight: 1, horizontalCentered: true, margins: { left: 0.4, right: 0.4, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } },
  });
  hoja.columns = CORTES.slice(1).map((x, i) => ({ width: (x - CORTES[i]) / 7 }));
  const alto = (fila, px) => { hoja.getRow(fila).height = px * 0.75; };
  /** Escribe en una fila, desde un punto hasta otro (une las celdas que haya entre los dos). */
  const poner = (fila, x1, x2, value, { font, ...mas } = {}) => {
    const [a, b] = [desde(x1), hasta(x2)];
    if (a !== b) hoja.mergeCells(fila, a, fila, b);
    for (let c = a; c <= b; c++) Object.assign(hoja.getCell(fila, c), mas);
    Object.assign(hoja.getCell(fila, a), { value, font: { ...LETRA, ...font } });
  };

  // Encabezado: logo y foto a la izquierda, datos a la derecha.
  ALTOS.forEach((px, i) => alto(i + 1, px));
  for (let f = 1; f <= 3; f++) for (let c = 1; c <= hasta(178); c++) hoja.getCell(f, c).fill = relleno(ROSA);
  const logo = await leerLogo();
  if (logo) hoja.addImage(libro.addImage({ buffer: logo, extension: 'png' }), { tl: punto(25, 0, 21), ext: { width: 128, height: 30 } });
  poner(1, 211, 517, 'HOJA DE COSTOS', { font: { bold: true, size: 14 }, alignment: { horizontal: 'center', vertical: 'middle' } });
  const abajo = { vertical: 'bottom' };
  const dato = (fila, rotulo, r1, r2, v1, v2, valor, { numFmt, horizontal = 'left' } = {}) => {
    poner(fila, r1, r2, rotulo, { alignment: { ...abajo, horizontal: r1 === 211 ? 'left' : 'right' } });
    poner(fila, v1, v2, valor, { alignment: { ...abajo, horizontal }, border: { bottom: FINO }, ...(numFmt ? { numFmt } : {}) });
  };
  dato(2, 'FECHA:', 450, 517, 517, 700, aFechaDB(h.fecha), { numFmt: 'dd/mm/yy', horizontal: 'center' });
  dato(4, 'SEGMENTO:', 211, 313, 313, 517, h.segmento);
  dato(6, 'CATEGORIA:', 211, 313, 313, 517, h.categoria);
  dato(8, 'REFERENCIA:', 211, 313, 313, 450, h.referencia);
  poner(8, 450, 517, 'OP:', { alignment: { ...abajo, horizontal: 'right' } });
  poner(8, 517, 654, h.op, { alignment: abajo, border: { bottom: FINO } });
  poner(10, 211, 313, 'DESCRIPCION', { alignment: abajo });
  poner(10, 381, 517, 'UNIDADES:', { alignment: { ...abajo, horizontal: 'right' } });
  poner(10, 517, 654, h.unidades ?? '', { alignment: { ...abajo, horizontal: 'left' }, border: { bottom: FINO } });
  let fila = ALTOS.length;
  for (const texto of enLineas(h.descripcion ?? '')) {
    fila += 1;
    alto(fila, 20.5);
    poner(fila, 211, 700, texto, { alignment: abajo, border: { bottom: FINO } });
  }

  // Cuadro de la foto, con borde negro grueso.
  const [arriba, fondo, orilla, grueso] = [5, 13, hasta(178), linea('medium')];
  for (let f = arriba; f <= fondo; f++) {
    for (let c = 1; c <= orilla; c++) {
      hoja.getCell(f, c).border = { ...(f === arriba && { top: grueso }), ...(f === fondo && { bottom: grueso }), ...(c === 1 && { left: grueso }), ...(c === orilla && { right: grueso }) };
    }
  }
  const url = h.foto || h.dibujo;
  const nombre = url?.startsWith(URL_BASE) ? url.slice(URL_BASE.length) : '';
  const extension = { png: 'png', jpg: 'jpeg' }[nombre.split('.').pop()]; // Excel no abre WEBP
  const foto = extension ? await leerImagen(nombre).catch(() => null) : null;
  if (foto) {
    const [w, a] = medidas(foto);
    const escala = Math.min(168 / w, 180 / a);
    const [width, height] = [w * escala, a * escala];
    hoja.addImage(libro.addImage({ buffer: foto, extension }), { tl: punto((178 - width) / 2, arriba - 1, (189 - height) / 2), ext: { width, height } });
  }

  fila += 1;
  alto(fila, 20);
  fila += 1;
  const G = 'FFD9D9D9';
  const centro = { horizontal: 'center', vertical: 'middle', wrapText: true };
  const izquierda = { vertical: 'middle', wrapText: true };
  /** Una tabla: título gris, encabezados, filas y total. columnas: [{ titulo, de, a, valor, centrado }] antes del consumo. */
  const seccion = (titulo, columnas, filas) => {
    alto(fila, 23);
    poner(fila, 0, 700, titulo, { font: { bold: true, size: 13, color: { argb: 'FFFFFFFF' } }, fill: relleno('FFA6A6A6'), alignment: centro });
    fila += 1;
    alto(fila, 21);
    for (const c of [...columnas, { titulo: 'CONSUMO', de: 381, a: 483 }, { titulo: 'PRECIO', de: 483, a: 585 }, { titulo: 'TOTAL', de: 585, a: 700 }]) {
      poner(fila, c.de, c.a, c.titulo, { font: { bold: true }, fill: relleno(G), alignment: centro, border: BORDE });
    }
    const primera = fila + 1;
    const letra = (x) => hoja.getColumn(desde(x)).letter;
    for (const f of filas) {
      fila += 1;
      // Un texto largo ocupa las líneas que necesite, para que se lea completo.
      alto(fila, 21 * Math.max(1, ...columnas.map((c) => Math.ceil(String(c.valor(f) ?? '').length / ((c.a - c.de) / 7.6)))));
      for (const c of columnas) poner(fila, c.de, c.a, c.valor(f), { border: BORDE, alignment: c.centrado ? centro : izquierda });
      const falta = (v) => (faltaEnFila(f) && v === null ? { fill: relleno('FFFFF2CC') } : {});
      const total = totalFila(f);
      poner(fila, 381, 483, f.consumo, { border: BORDE, numFmt: Number.isInteger(f.consumo ?? 0) ? '#,##0' : '#,##0.0##', alignment: centro, ...falta(f.consumo) });
      poner(fila, 483, 585, f.precio, { border: BORDE, numFmt: pesos(f.precio), alignment: { vertical: 'middle' }, ...falta(f.precio) });
      poner(fila, 585, 700, { formula: `ROUND(${letra(381)}${fila}*${letra(483)}${fila},2)`, result: total }, { border: BORDE, numFmt: pesos(total), alignment: { vertical: 'middle' } });
    }
    fila += 1;
    alto(fila, 21);
    const suma = Math.round(filas.reduce((s, f) => s + totalFila(f), 0) * 100) / 100;
    poner(fila, 0, 585, `TOTAL ${titulo}`, { font: { bold: true }, fill: relleno(G), alignment: { horizontal: 'right', vertical: 'middle' }, border: BORDE });
    poner(fila, 585, 700, filas.length ? { formula: `SUM(${letra(585)}${primera}:${letra(585)}${fila - 1})`, result: suma } : 0, { font: { bold: true }, numFmt: pesos(suma), border: BORDE, alignment: { vertical: 'middle' } });
    fila += 1;
  };

  const codigo = { titulo: 'CODIGO', de: 0, a: 68, valor: (f) => f.codigo };
  seccion('MATERIA PRIMA', [
    codigo,
    { titulo: 'DESCRIPCION', de: 68, a: 279, valor: (f) => f.descripcion, centrado: true },
    { titulo: 'ANCHO', de: 279, a: 381, valor: (f) => f.ancho, centrado: true },
  ], h.materiaPrima);
  seccion('INSUMOS', [codigo, { titulo: 'DESCRIPCION', de: 68, a: 381, valor: (f) => f.descripcion }], h.insumos);
  seccion('PROCESOS', [
    { titulo: 'TIPO PROCESO', de: 0, a: 142, valor: (f) => f.tipo },
    { titulo: 'PROVEEDOR', de: 142, a: 244, valor: (f) => f.proveedor, centrado: true },
    { titulo: 'DESCRIPCION', de: 244, a: 381, valor: (f) => f.descripcion, centrado: true },
  ], h.procesos);
  return Buffer.from(await libro.xlsx.writeBuffer());
}

export const nombreArchivoCosto = (h) => `hoja-de-costos-OP-${paraArchivo(h.op)}-${paraArchivo(h.referencia)}.xlsx`;
