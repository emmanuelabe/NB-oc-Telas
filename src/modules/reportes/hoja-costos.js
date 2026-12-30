// Hoja de costos en Excel, con el mismo formato que usa la empresa. Los totales van con fórmulas: si
// cambian un consumo o un precio en el archivo, se calcula solo.
import ExcelJS from 'exceljs';
import { aFechaDB } from '@/lib/formato';
import { faltaEnFila, hojaCompleta, totalesHoja, totalFila } from '@/lib/costos';
import { leerImagen, URL_BASE } from '@/lib/uploads';
import { EMPRESA, FECHA, leerLogo, paraArchivo, ROSA } from './comun';

const PESOS = '"$" #,##0.##;-"$" #,##0.##;"$" "-"';
const FINO = { style: 'thin', color: { argb: 'FF000000' } };
const BORDE = { top: FINO, left: FINO, bottom: FINO, right: FINO };
const relleno = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });

export async function excelHojaCosto(h) {
  const libro = new ExcelJS.Workbook();
  libro.creator = EMPRESA.nombre;
  const hoja = libro.addWorksheet('Hoja de costos', {
    views: [{ showGridLines: false }],
    pageSetup: { orientation: 'portrait', paperSize: 1, fitToPage: true, fitToWidth: 1, fitToHeight: 1, horizontalCentered: true, margins: { left: 0.4, right: 0.4, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } },
  });
  hoja.columns = [18, 16, 34, 12, 15, 17].map((width) => ({ width }));

  // Encabezado: logo y dibujo a la izquierda, datos a la derecha.
  for (let f = 1; f <= 3; f++) for (let c = 1; c <= 2; c++) hoja.getCell(f, c).fill = relleno(ROSA);
  const logo = await leerLogo();
  if (logo) hoja.addImage(libro.addImage({ buffer: logo, extension: 'png' }), { tl: { col: 0.25, row: 0.5 }, ext: { width: 190, height: 45 } });
  const nombre = h.dibujo?.startsWith(URL_BASE) ? h.dibujo.slice(URL_BASE.length) : '';
  const extension = { png: 'png', jpg: 'jpeg' }[nombre.split('.').pop()]; // Excel no abre WEBP
  const dibujo = extension ? await leerImagen(nombre).catch(() => null) : null;
  if (dibujo) hoja.addImage(libro.addImage({ buffer: dibujo, extension }), { tl: { col: 0.3, row: 4.2 }, ext: { width: 150, height: 150 } });
  hoja.mergeCells('C1:F1');
  Object.assign(hoja.getCell('C1'), { value: 'HOJA DE COSTOS', font: { bold: true, size: 14 }, alignment: { horizontal: 'center' } });
  const dato = (fila, rotulo, valor, formato) => {
    Object.assign(hoja.getCell(fila, 3), { value: rotulo, font: { bold: true }, alignment: { horizontal: 'right' } });
    hoja.mergeCells(fila, 4, fila, 6);
    const c = hoja.getCell(fila, 4);
    Object.assign(c, { value: valor, border: { bottom: FINO }, alignment: { horizontal: 'left', wrapText: true, vertical: 'top' } });
    if (formato) c.numFmt = formato;
  };
  dato(3, 'FECHA:', aFechaDB(h.fecha), FECHA);
  dato(5, 'SEGMENTO:', h.segmento);
  dato(6, 'CATEGORIA:', h.categoria);
  dato(8, 'REFERENCIA:', h.referencia);
  dato(9, 'OP:', h.op);
  dato(10, 'UNIDADES:', h.unidades ?? '');
  dato(11, 'DESCRIPCION:', h.descripcion);
  hoja.getRow(11).height = 15 * Math.max(1, Math.min(6, Math.ceil(h.descripcion.length / 42)));

  let fila = 14;
  const unir = (f, a, b) => a !== b && hoja.mergeCells(f, a, f, b);
  /** Una sección con su título gris, sus filas y su total. columnas: [{ titulo, de, hasta?, valor }] de la 1 a la 3. */
  const seccion = (titulo, columnas, filas) => {
    unir(fila, 1, 6);
    Object.assign(hoja.getCell(fila, 1), { value: titulo, font: { bold: true, size: 12, color: { argb: 'FFFFFFFF' } }, fill: relleno('FFA6A6A6'), alignment: { horizontal: 'center' } });
    fila += 1;
    const finales = [{ titulo: 'CONSUMO', de: 4 }, { titulo: 'PRECIO', de: 5 }, { titulo: 'TOTAL', de: 6 }];
    for (const c of [...columnas, ...finales]) {
      unir(fila, c.de, c.hasta ?? c.de);
      Object.assign(hoja.getCell(fila, c.de), { value: c.titulo, font: { bold: true }, fill: relleno('FFD9D9D9'), alignment: { horizontal: 'center' }, border: BORDE });
    }
    const primera = fila + 1;
    for (const f of filas) {
      fila += 1;
      for (const c of columnas) {
        unir(fila, c.de, c.hasta ?? c.de);
        Object.assign(hoja.getCell(fila, c.de), { value: c.valor(f), border: BORDE, alignment: { wrapText: true, vertical: 'middle' } });
      }
      const falta = faltaEnFila(f);
      Object.assign(hoja.getCell(fila, 4), { value: f.consumo, border: BORDE, numFmt: '#,##0.###', alignment: { horizontal: 'center', vertical: 'middle' } });
      Object.assign(hoja.getCell(fila, 5), { value: f.precio, border: BORDE, numFmt: PESOS, alignment: { vertical: 'middle' } });
      Object.assign(hoja.getCell(fila, 6), { value: { formula: `ROUND(D${fila}*E${fila},2)`, result: totalFila(f) }, border: BORDE, numFmt: PESOS, alignment: { vertical: 'middle' } });
      if (falta) for (const c of [4, 5]) if (hoja.getCell(fila, c).value === null) hoja.getCell(fila, c).fill = relleno('FFFFF2CC');
    }
    fila += 1;
    unir(fila, 1, 5);
    const suma = filas.reduce((s, f) => s + totalFila(f), 0);
    Object.assign(hoja.getCell(fila, 1), { value: `TOTAL ${titulo}`, font: { bold: true }, fill: relleno('FFD9D9D9'), alignment: { horizontal: 'right' }, border: BORDE });
    Object.assign(hoja.getCell(fila, 6), { value: filas.length ? { formula: `SUM(F${primera}:F${fila - 1})`, result: suma } : 0, font: { bold: true }, numFmt: PESOS, border: BORDE });
    const total = fila;
    fila += 1;
    return total;
  };

  const telas = seccion('MATERIA PRIMA', [
    { titulo: 'CODIGO', de: 1, valor: (f) => f.codigo },
    { titulo: 'ANCHO', de: 2, valor: (f) => f.ancho },
    { titulo: 'DESCRIPCION', de: 3, valor: (f) => f.descripcion },
  ], h.materiaPrima);
  const insumos = seccion('INSUMOS', [
    { titulo: 'CODIGO', de: 1, valor: (f) => f.codigo },
    { titulo: 'DESCRIPCION', de: 2, hasta: 3, valor: (f) => f.descripcion },
  ], h.insumos);
  const procesos = seccion('PROCESOS', [
    { titulo: 'TIPO PROCESO', de: 1, valor: (f) => f.tipo },
    { titulo: 'PROVEEDOR', de: 2, valor: (f) => f.proveedor },
    { titulo: 'DESCRIPCION', de: 3, valor: (f) => f.descripcion },
  ], h.procesos);

  const t = totalesHoja(h);
  const cierre = (rotulo, formula, result) => {
    unir(fila, 1, 5);
    Object.assign(hoja.getCell(fila, 1), { value: rotulo, font: { bold: true, size: 12 }, alignment: { horizontal: 'right' }, border: BORDE });
    Object.assign(hoja.getCell(fila, 6), { value: { formula, result }, font: { bold: true, size: 12 }, numFmt: PESOS, border: BORDE });
    fila += 1;
  };
  fila += 1;
  cierre(`COSTO TOTAL POR PRENDA${hojaCompleta(h) ? '' : ' (FALTAN DATOS)'}`, `F${telas}+F${insumos}+F${procesos}`, t.prenda);
  if (h.unidades) cierre(`COSTO DE LAS ${h.unidades} PRENDAS`, `F${fila - 1}*D10`, t.orden);
  return Buffer.from(await libro.xlsx.writeBuffer());
}

export const nombreArchivoCosto = (h) => `hoja-de-costos-OP-${paraArchivo(h.op)}-${paraArchivo(h.referencia)}.xlsx`;
