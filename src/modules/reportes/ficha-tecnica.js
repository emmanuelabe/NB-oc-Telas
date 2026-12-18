// Ficha técnica / orden de trabajo en PDF y en Excel (carta vertical): la misma ficha de Diseño con lo
// que llenó Corte. Los datos vienen de fichaParaImprimir (src/lib/ficha.js), igual que la página.
import { URL_BASE, nombreArchivoSeguro, leerImagen } from '@/lib/uploads';
import { formatoDuracion } from '@/lib/corte';
import { numeroFicha, textoFaltante } from '@/lib/ficha';
import { ESTADOS_TRABAJO } from '@/lib/trabajo';
import { EMPRESA, ROSA, GRIS, paraArchivo } from './comun';
import { color, ANCHO_UTIL, generarPdf } from './pdf';
import { nuevoLibro, bufferDeLibro } from './excel';

const NOMBRE = 'Ficha técnica / orden de trabajo';
const fechaCorta = (texto) => (texto ? texto.split('-').reverse().join('/') : '');

/** Lee las imágenes de la ficha (solo JPG y PNG, que son las que entienden el PDF y el Excel). */
async function leerImagenes(imagenes) {
  const leidas = [];
  for (const img of imagenes) {
    const nombre = img.url?.startsWith(URL_BASE) ? nombreArchivoSeguro(img.url.slice(URL_BASE.length)) : null;
    if (!nombre || nombre.endsWith('.webp')) continue;
    const buffer = await leerImagen(nombre).catch(() => null);
    // Si la foto no está ni en la base ni en el disco, la ficha sale sin ella.
    if (buffer) leidas.push({ ...img, buffer, extension: nombre.endsWith('.png') ? 'png' : 'jpeg', tamano: tamanoImagen(buffer) });
  }
  return leidas;
}

/** Ancho y alto (en píxeles) de una imagen PNG o JPG, para que no salga estirada en el Excel. */
function tamanoImagen(b) {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { ancho: b.readUInt32BE(16), alto: b.readUInt32BE(20) };
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) {
      i++;
      continue;
    }
    const marca = b[i + 1];
    const largo = b.readUInt16BE(i + 2);
    if (marca >= 0xc0 && marca <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marca)) return { ancho: b.readUInt16BE(i + 7), alto: b.readUInt16BE(i + 5) };
    i += 2 + largo;
  }
  return { ancho: 400, alto: 400 };
}

/** Columnas de la tabla de telas (iguales en el PDF y el Excel). */
const COLUMNAS_TELA = [
  { titulo: 'Tela', valor: (t) => [t.tela, t.color].filter(Boolean).join(' · ') },
  { titulo: 'Ancho tela', valor: (t) => t.ancho, num: true },
  { titulo: 'Largo trazo', valor: (t) => t.largoTrazo, num: true },
  { titulo: 'Promedio teórico', valor: (t) => t.promedioTeorico, num: true },
  { titulo: 'Promedio real', valor: (t) => t.promedioReal, num: true },
  { titulo: 'Capas', valor: (t) => numeroFicha(t.capas), num: true },
  { titulo: 'Mts extendidos', valor: (t) => numeroFicha(t.extendidos), num: true },
  { titulo: 'Sesgos', valor: (t) => numeroFicha(t.sesgos), num: true },
  { titulo: 'Retazos', valor: (t) => numeroFicha(t.retazos), num: true },
  { titulo: 'Faltante', valor: (t) => textoFaltante(t.faltante), num: true },
];
const COLUMNAS_PRECIO = [
  { titulo: 'Tela', valor: (t) => [t.tela, t.color].filter(Boolean).join(' · ') },
  { titulo: 'Precio ($)', valor: (t) => t.precio, num: true },
  { titulo: 'Fecha entrada', valor: (t) => t.fechaEntrada },
  { titulo: 'No. factura', valor: (t) => t.factura },
];

/** Línea final: hoja de corte, tiempo total (y de cada subproceso) y personal. */
function textoPie(f) {
  const partes = [];
  if (f.hoja) partes.push(`Hoja de corte ${f.hoja.codigo}.`);
  if (f.tiempos?.suma > 0) {
    const cada = f.tiempos.filas.filter((x) => x.segundos > 0).map((x) => `${x.nombre} ${formatoDuracion(x.segundos)}`).join(' · ');
    partes.push(`Tiempo total de la orden: ${formatoDuracion(f.tiempos.suma)} (${cada}).`);
  }
  if (f.hoja?.personas.length) partes.push(`Personal: ${f.hoja.personas.join(', ')}.`);
  return partes.join(' ');
}

// ---------------------------------------------------------------- PDF

const BORDE = '#555555';
const FONDO_TITULO = '#F3E5EE';
const FONDO_CORTE = '#FFF8FC';
/** Bordes de las tablas; `apretado` quita espacio dentro de las celdas para que quepa en una hoja. */
const lineas = (apretado = false) => ({
  hLineColor: () => BORDE,
  vLineColor: () => BORDE,
  hLineWidth: () => 0.7,
  vLineWidth: () => 0.7,
  paddingLeft: () => 3,
  paddingRight: () => 3,
  paddingTop: () => (apretado ? 0.6 : 2),
  paddingBottom: () => (apretado ? 0.6 : 2),
});
const casillaPdf = (titulo, valor, tamano = 9) => ({
  stack: [
    { text: titulo.toUpperCase(), fontSize: 6.5, bold: true, color: '#444444' },
    { text: valor || ' ', fontSize: tamano, margin: [0, 1, 0, 0] },
  ],
});
const filaCasillas = (casillas, widths, apretado) => ({
  table: { widths: widths ?? casillas.map(() => '*'), body: [casillas] },
  layout: lineas(apretado),
  margin: [0, -0.7, 0, 0],
});
const tituloCol = (t, num) => ({ text: t.toUpperCase(), bold: true, fontSize: 6.5, fillColor: FONDO_TITULO, alignment: num ? 'right' : 'left' });

/** Tabla de la ficha en PDF: títulos con fondo y filas con borde. */
function tablaPdfFicha(columnas, filas, { widths, fondo = () => null, letra = 8, apretado = false } = {}) {
  return {
    table: {
      headerRows: 1,
      dontBreakRows: true,
      widths: widths ?? columnas.map(() => '*'),
      body: [
        columnas.map((c) => tituloCol(c.titulo, c.num)),
        ...filas.map((f) =>
          columnas.map((c, k) => ({
            text: String(c.valor(f) ?? ''),
            fontSize: letra,
            alignment: c.num ? 'right' : 'left',
            fillColor: fondo(c, k, f) ?? undefined,
          })),
        ),
      ],
    },
    layout: lineas(apretado),
    margin: [0, -0.7, 0, 0],
  };
}

export async function pdfFichaTecnica(f, { conPrecios = false } = {}) {
  const imagenes = await leerImagenes(f.imagenes);
  const muestras = imagenes.filter((i) => i.tipo === 'muestra');
  const dibujos = ['frente', 'espalda'].flatMap((tipo) => imagenes.filter((i) => i.tipo === tipo));
  const extra = Object.fromEntries(imagenes.map((img, k) => [`img${k}`, img.buffer]));
  const clave = (img) => `img${imagenes.indexOf(img)}`;

  const insumos = f.insumos.length ? f.insumos : [{ insumo: '', medida: '', cantidad: '', porTalla: f.tallas.map(() => ''), notaTallas: '' }];
  const columnasInsumo = [
    { titulo: 'Insumos', valor: (i) => [i.insumo, i.notaTallas].filter(Boolean).join('\n') },
    { titulo: 'Medida', valor: (i) => i.medida },
    { titulo: 'Cant./prenda', valor: (i) => i.cantidad, num: true },
    ...f.tallas.map((t, j) => ({ titulo: t, valor: (i) => i.porTalla[j], num: true })),
  ];
  const filasTalla = [
    { nombre: 'Proporción', valores: f.filaTallas.proporcion, total: '' },
    { nombre: 'Real', valores: f.filaTallas.real, total: '' },
    { nombre: 'Unidades cortadas', valores: f.filaTallas.unidades.map((v) => (v === null ? '' : v)), total: f.totalUnidades ?? '', corte: true },
  ];
  const columnasTalla = [
    { titulo: 'Tallas', valor: (r) => r.nombre },
    ...f.tallas.map((t, j) => ({ titulo: t, valor: (r) => r.valores[j], num: true })),
    { titulo: 'Total', valor: (r) => r.total, num: true },
  ];
  const telas = f.telas.length ? f.telas : [{}];
  const deCorte = new Set([4, 5, 6, 8, 9]);

  const anchoImagenes = ANCHO_UTIL - 8;
  const pie = textoPie(f);
  // a: versión apretada (menos espacio en las celdas); altoDibujo: alto máximo de frente y espalda.
  const armar = ({ altoDibujo, a }) => {
    const contenido = [
      {
        table: {
          widths: [125, '*', 70],
          body: [
            [
              { image: 'logo', width: 115, margin: [0, 3, 0, 0] },
              { text: 'FICHA TÉCNICA / ORDEN DE TRABAJO', bold: true, fontSize: 13, alignment: 'center', margin: [0, 9, 0, 0] },
              { stack: [{ text: 'N°', fontSize: 7, bold: true }, { text: f.op, fontSize: 15, bold: true, color: color(ROSA) }], alignment: 'center' },
            ],
          ],
        },
        layout: { ...lineas(a), hLineWidth: () => 1.2, vLineWidth: () => 1.2, hLineColor: () => '#333333', vLineColor: () => '#333333' },
      },
      filaCasillas([casillaPdf('Referencia', f.referencia, 12), casillaPdf('Fecha', fechaCorta(f.fecha)), casillaPdf('PLU', f.plu)], ['40%', '30%', '30%'], a),
      filaCasillas([casillaPdf('Molde', f.molde), casillaPdf('Estado', ESTADOS_TRABAJO[f.estado] ?? f.estado)], undefined, a),
      filaCasillas([casillaPdf('Descripción de diseño', f.descripcion)], undefined, a),
      filaCasillas([casillaPdf('Instrucción de lavado', f.lavado)], undefined, a),
      filaCasillas([casillaPdf('Hilos', f.hilos)], undefined, a),
      tablaPdfFicha(columnasInsumo, insumos, { widths: ['*', 60, 48, ...f.tallas.map(() => 34)], apretado: a }),
      filaCasillas([casillaPdf('Procesos', f.procesos), casillaPdf('Marquilla', f.marquilla)], undefined, a),
      filaCasillas([casillaPdf('Especificaciones', f.especificaciones)], undefined, a),
      {
        table: {
          widths: ['38%', '62%'],
          dontBreakRows: true,
          body: [
            [
              {
                stack: [
                  { text: 'MUESTRAS TELAS', fontSize: 6.5, bold: true, color: '#444444', margin: [0, 0, 0, 3] },
                  muestras.length
                    ? { columns: muestras.slice(0, 6).map((m) => ({ image: clave(m), fit: [62, 62], width: 66 })), columnGap: 3 }
                    : { text: 'Sin muestras', fontSize: 8, color: color(GRIS) },
                ],
              },
              {
                stack: [
                  { text: 'FRENTE / ESPALDA', fontSize: 6.5, bold: true, color: '#444444', margin: [0, 0, 0, 3] },
                  dibujos.length
                    ? {
                        columns: dibujos.map((d) => ({
                          stack: [
                            { image: clave(d), fit: [(anchoImagenes * 0.62) / dibujos.length - 10, altoDibujo], alignment: 'center' },
                            { text: d.tipo === 'frente' ? 'FRENTE' : 'ESPALDA', fontSize: 6.5, bold: true, alignment: 'center' },
                          ],
                        })),
                      }
                    : { text: 'Sin dibujos', fontSize: 8, color: color(GRIS) },
                ],
              },
            ],
          ],
        },
        layout: lineas(a),
        margin: [0, -0.7, 0, 0],
      },
      tablaPdfFicha(columnasTalla, filasTalla, {
        widths: [80, ...f.tallas.map(() => '*'), 45],
        apretado: a,
        fondo: (_c, k, r) => (r.corte && k > 0 ? FONDO_CORTE : k === 0 ? '#FAF5F8' : null),
      }),
      tablaPdfFicha(COLUMNAS_TELA, telas, {
        widths: ['*', 38, 48, 46, 42, 34, 46, 34, 38, 52],
        letra: 7.5,
        apretado: a,
        fondo: (_c, k) => (deCorte.has(k) ? FONDO_CORTE : null),
      }),
    ];
    if (conPrecios) contenido.push({ ...tablaPdfFicha(COLUMNAS_PRECIO, f.precios?.length ? f.precios : telas, { widths: ['*', 80, 80, 90], apretado: a }), margin: [0, a ? 3 : 6, 0, 0] });
    if (pie) contenido.push({ text: pie, fontSize: 8, margin: [0, a ? 3 : 6, 0, 0] });
    return contenido;
  };

  // La ficha va en una sola hoja: si no cabe, se aprietan las celdas y se achican los dibujos poco a poco.
  // e: tamaño de la letra (1 = normal).
  const intentos = [
    { altoDibujo: 175, a: false, e: 1 },
    { altoDibujo: 175, a: true, e: 1 },
    { altoDibujo: 145, a: true, e: 1 },
    { altoDibujo: 145, a: true, e: 0.9 },
    { altoDibujo: 115, a: true, e: 0.9 },
    { altoDibujo: 115, a: true, e: 0.8 },
    { altoDibujo: 90, a: true, e: 0.8 },
    { altoDibujo: 90, a: true, e: 0.7 },
    { altoDibujo: 70, a: true, e: 0.6 },
  ];
  let pdf;
  for (const intento of intentos) {
    pdf = await generarPdf({
      nombreReporte: NOMBRE,
      asunto: `OP ${f.op} · Ref. ${f.referencia}`,
      pie: `OP ${f.op} · Ref. ${f.referencia}`,
      contenido: letraA(armar(intento), intento.e),
      imagenes: extra,
    });
    if (paginasPdf(pdf) <= 1) break;
  }
  return pdf;
}

/** Cambia el tamaño de todas las letras del contenido (e: 0,8 = 80 %). */
function letraA(nodo, e) {
  if (e === 1) return nodo;
  if (Array.isArray(nodo)) return nodo.map((n) => letraA(n, e));
  if (!nodo || typeof nodo !== 'object' || Buffer.isBuffer(nodo)) return nodo;
  const copia = Object.fromEntries(Object.entries(nodo).map(([k, v]) => [k, typeof v === 'function' ? v : letraA(v, e)]));
  if (typeof copia.fontSize === 'number') copia.fontSize *= e;
  else if (typeof copia.text === 'string') copia.fontSize = 9 * e;
  return copia;
}

/** Cuántas hojas tiene un PDF ya generado. */
const paginasPdf = (buffer) => (buffer.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length;

// ---------------------------------------------------------------- Excel

export async function excelFichaTecnica(f, { conPrecios = false } = {}) {
  const { libro, logo } = await nuevoLibro(NOMBRE, `OP ${f.op} · Ref. ${f.referencia}`);
  const n = f.tallas.length;
  const C = Math.max(10, 3 + n, 2 + n); // columnas de la hoja: las de la tabla más ancha
  const hoja = libro.addWorksheet('Ficha técnica', {
    views: [{ showGridLines: false }],
    pageSetup: {
      orientation: 'portrait',
      paperSize: 1, // carta
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.55, header: 0.2, footer: 0.25 },
    },
    headerFooter: { oddFooter: `&L&8${EMPRESA.nombre} · ${NOMBRE} · OP ${f.op}&R&8Página &P de &N` },
  });
  hoja.columns = Array.from({ length: C }, (_, i) => ({ width: i === 0 ? 24 : 11 }));
  const borde = { style: 'thin', color: { argb: 'FF555555' } };
  const caja = { top: borde, left: borde, bottom: borde, right: borde };
  const fondo = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
  let fila = 1;

  // Encabezado: logo, Dumesa, nombre del reporte y el N° de la ficha.
  hoja.getRow(1).height = 40;
  if (logo !== undefined) hoja.addImage(logo, { tl: { col: 0, row: 0.15 }, ext: { width: 170, height: 40 }, editAs: 'absolute' });
  const linea = (r, valor, font, alto) => {
    hoja.mergeCells(r, 1, r, C);
    const c = hoja.getCell(r, 1);
    c.value = valor;
    c.font = font;
    c.alignment = { vertical: 'middle' };
    if (alto) hoja.getRow(r).height = alto;
  };
  linea(2, EMPRESA.nombre, { bold: true, size: 16, color: { argb: ROSA } }, 22);
  linea(3, `${EMPRESA.nit} · ${EMPRESA.marca}`, { size: 10, color: { argb: GRIS } });
  for (let c = 1; c <= C; c++) hoja.getCell(4, c).border = { bottom: { style: 'medium', color: { argb: ROSA } } };
  hoja.mergeCells(5, 1, 5, C - 2);
  Object.assign(hoja.getCell(5, 1), { value: 'FICHA TÉCNICA / ORDEN DE TRABAJO', font: { bold: true, size: 15 } });
  hoja.mergeCells(5, C - 1, 5, C);
  Object.assign(hoja.getCell(5, C - 1), {
    value: `N° ${f.op}`,
    font: { bold: true, size: 15, color: { argb: ROSA } },
    alignment: { horizontal: 'right' },
  });
  hoja.getRow(5).height = 24;
  fila = 7;

  // Casillas: título pequeño arriba y el valor abajo, en un recuadro.
  const altoTexto = (texto, anchoCols) =>
    String(texto ?? '')
      .split('\n')
      .reduce((a, l) => a + Math.max(1, Math.ceil(l.length / Math.max(8, anchoCols * 1.1))), 0) * 13 + 4;
  const casillas = (lista) => {
    const ancho = Math.floor(C / lista.length);
    let alto = 16;
    lista.forEach(([titulo, valor], k) => {
      const desde = 1 + k * ancho;
      const hasta = k === lista.length - 1 ? C : desde + ancho - 1;
      hoja.mergeCells(fila, desde, fila, hasta);
      hoja.mergeCells(fila + 1, desde, fila + 1, hasta);
      const t = hoja.getCell(fila, desde);
      t.value = titulo.toUpperCase();
      t.font = { bold: true, size: 8, color: { argb: 'FF444444' } };
      const v = hoja.getCell(fila + 1, desde);
      v.value = valor || '';
      v.font = { size: 10 };
      v.alignment = { vertical: 'top', wrapText: true };
      const cols = hoja.columns.slice(desde - 1, hasta).reduce((s, c) => s + c.width, 0);
      alto = Math.max(alto, altoTexto(valor, cols));
      for (let c = desde; c <= hasta; c++) {
        hoja.getCell(fila, c).border = { top: borde, left: c === desde ? borde : undefined, right: c === hasta ? borde : undefined };
        hoja.getCell(fila + 1, c).border = { bottom: borde, left: c === desde ? borde : undefined, right: c === hasta ? borde : undefined };
      }
    });
    hoja.getRow(fila).height = 12;
    hoja.getRow(fila + 1).height = alto;
    fila += 2;
  };
  // Tabla con títulos de fondo rosado claro y celdas con borde.
  const tabla = (columnas, filas, colorFondo = () => null) => {
    const t = hoja.getRow(fila);
    columnas.forEach((c, k) => {
      const celda = t.getCell(k + 1);
      celda.value = c.titulo.toUpperCase();
      celda.font = { bold: true, size: 8 };
      celda.fill = fondo('FFF3E5EE');
      celda.border = caja;
      celda.alignment = { vertical: 'middle', wrapText: true, horizontal: c.num ? 'right' : 'left' };
    });
    t.height = 24;
    fila++;
    for (const f2 of filas) {
      const r = hoja.getRow(fila);
      let alto = 15;
      columnas.forEach((c, k) => {
        const celda = r.getCell(k + 1);
        const v = c.valor(f2);
        celda.value = v === null || v === undefined ? '' : v;
        celda.font = { size: 10 };
        celda.border = caja;
        celda.alignment = { vertical: 'top', wrapText: true, horizontal: c.num ? 'right' : 'left' };
        const color2 = colorFondo(c, k, f2);
        if (color2) celda.fill = fondo(color2);
        alto = Math.max(alto, altoTexto(String(celda.value), hoja.columns[k].width));
      });
      r.height = alto;
      fila++;
    }
    fila++;
  };

  casillas([['Referencia', f.referencia], ['Fecha', fechaCorta(f.fecha)], ['PLU', f.plu]]);
  casillas([['Molde', f.molde], ['Estado', ESTADOS_TRABAJO[f.estado] ?? f.estado]]);
  casillas([['Descripción de diseño', f.descripcion]]);
  casillas([['Instrucción de lavado', f.lavado]]);
  casillas([['Hilos', f.hilos]]);
  fila++;
  const insumos = f.insumos.length ? f.insumos : [{ insumo: '', medida: '', cantidad: '', porTalla: f.tallas.map(() => ''), notaTallas: '' }];
  tabla(
    [
      { titulo: 'Insumos', valor: (i) => [i.insumo, i.notaTallas].filter(Boolean).join('\n') },
      { titulo: 'Medida', valor: (i) => i.medida },
      { titulo: 'Cant./prenda', valor: (i) => i.cantidad, num: true },
      ...f.tallas.map((t, j) => ({ titulo: t, valor: (i) => i.porTalla[j], num: true })),
    ],
    insumos,
  );
  casillas([['Procesos', f.procesos], ['Marquilla', f.marquilla]]);
  casillas([['Especificaciones', f.especificaciones]]);

  // Muestras de tela (a la izquierda) y dibujos de frente y espalda (a la derecha).
  const imagenes = await leerImagenes(f.imagenes);
  const muestras = imagenes.filter((i) => i.tipo === 'muestra');
  const dibujos = ['frente', 'espalda'].flatMap((tipo) => imagenes.filter((i) => i.tipo === tipo));
  fila++;
  hoja.getCell(fila, 1).value = 'MUESTRAS TELAS';
  hoja.getCell(fila, 4).value = 'FRENTE / ESPALDA';
  hoja.getCell(fila, 1).font = hoja.getCell(fila, 4).font = { bold: true, size: 8, color: { argb: 'FF444444' } };
  fila++;
  const filasImagen = dibujos.length || muestras.length ? 12 : 2;
  const ajustar = (img, maxAncho, maxAlto) => {
    const escala = Math.min(maxAncho / img.tamano.ancho, maxAlto / img.tamano.alto, 1);
    return { width: Math.round(img.tamano.ancho * escala), height: Math.round(img.tamano.alto * escala) };
  };
  // Hasta 6 muestras: 3 por fila, cada una en su columna (A, B y C).
  muestras.slice(0, 6).forEach((m, k) => {
    const id = libro.addImage({ buffer: m.buffer, extension: m.extension });
    hoja.addImage(id, { tl: { col: k % 3, row: fila - 1 + Math.floor(k / 3) * 5.5 }, ext: ajustar(m, 62, 62), editAs: 'oneCell' });
  });
  if (!muestras.length) hoja.getCell(fila, 1).value = 'Sin muestras';
  dibujos.forEach((d, k) => {
    const id = libro.addImage({ buffer: d.buffer, extension: d.extension });
    hoja.addImage(id, { tl: { col: 3 + k * 3, row: fila - 1 }, ext: ajustar(d, 220, 175), editAs: 'oneCell' });
  });
  if (!dibujos.length) hoja.getCell(fila, 4).value = 'Sin dibujos';
  for (let r = fila; r < fila + filasImagen; r++) hoja.getRow(r).height = 15;
  fila += filasImagen + 1;

  tabla(
    [
      { titulo: 'Tallas', valor: (r) => r.nombre },
      ...f.tallas.map((t, j) => ({ titulo: t, valor: (r) => r.valores[j], num: true })),
      { titulo: 'Total', valor: (r) => r.total, num: true },
    ],
    [
      { nombre: 'PROPORCIÓN', valores: f.filaTallas.proporcion, total: '' },
      { nombre: 'REAL', valores: f.filaTallas.real, total: '' },
      { nombre: 'UNIDADES CORTADAS', valores: f.filaTallas.unidades.map((v) => (v === null ? '' : v)), total: f.totalUnidades ?? '', corte: true },
    ],
    (_c, k, r) => (r.corte && k > 0 ? 'FFFFF8FC' : null),
  );
  const deCorte = new Set([4, 5, 6, 8, 9]);
  tabla(COLUMNAS_TELA, f.telas.length ? f.telas : [{}], (_c, k) => (deCorte.has(k) ? 'FFFFF8FC' : null));
  if (conPrecios) tabla(COLUMNAS_PRECIO, f.precios?.length ? f.precios : f.telas.length ? f.telas : [{}]);
  const pie = textoPie(f);
  if (pie) {
    hoja.mergeCells(fila, 1, fila, C);
    Object.assign(hoja.getCell(fila, 1), { value: pie, font: { size: 9 }, alignment: { wrapText: true, vertical: 'top' } });
    hoja.getRow(fila).height = altoTexto(pie, hoja.columns.reduce((s, c) => s + c.width, 0));
  }
  return bufferDeLibro(libro);
}

export const nombreArchivoFicha = (f, extension) => `ficha-tecnica-OP-${paraArchivo(f.op)}-${paraArchivo(f.referencia)}.${extension}`;
