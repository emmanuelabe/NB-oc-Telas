// Saca los dibujos (frente y espalda de la prenda) que Diseño pega en la ficha técnica .xls. Vienen
// como imágenes de Office Art dentro del libro (casi siempre EMF, vectoriales, pegados desde el programa
// de diseño; a veces PNG o JPEG). Solo se leen; la conversión de EMF/WMF/BMP a PNG la hace el agente
// en Windows (scripts/dibujo-a-png.ps1), porque necesita el dibujante de Windows.
//
// dibujosDeFicha(buffer, nombreHoja) → [{ formato: 'emf'|'wmf'|'png'|'jpeg'|'dib', datos: Buffer, fila, col }]
// en el orden de la hoja (de arriba a abajo, de izquierda a derecha). Si no se puede ubicar cada dibujo
// en la hoja, salen todos los del libro en su orden.
import zlib from 'node:zlib';
import XLSX from 'xlsx';

const BOF = 0x0809;
const EOF = 0x000a;
const CONTINUE = 0x003c;
const BOUNDSHEET = 0x0085;
const MSODRAWINGGROUP = 0x00eb;
const MSODRAWING = 0x00ec;

/** Registros BIFF del stream Workbook: [{ tipo, inicio, datos }]. */
function registros(stream) {
  const lista = [];
  let p = 0;
  while (p + 4 <= stream.length) {
    const tipo = stream.readUInt16LE(p);
    const largo = stream.readUInt16LE(p + 2);
    lista.push({ tipo, inicio: p, datos: stream.subarray(p + 4, p + 4 + largo) });
    p += 4 + largo;
  }
  return lista;
}

/** Recorre registros de Office Art (contenedores adentro). visita(rec) por cada uno. */
function recorrerArt(buf, visita, desde = 0, hasta = buf.length) {
  let p = desde;
  while (p + 8 <= hasta) {
    const verInst = buf.readUInt16LE(p);
    const tipo = buf.readUInt16LE(p + 2);
    const largo = buf.readUInt32LE(p + 4);
    const fin = Math.min(hasta, p + 8 + largo);
    const rec = { ver: verInst & 0x0f, inst: verInst >> 4, tipo, inicio: p + 8, fin, buf };
    visita(rec);
    if (rec.ver === 0x0f) recorrerArt(buf, visita, p + 8, fin);
    p = fin;
  }
}

/** Una imagen BLIP (registro F01A…F029) → { formato, datos } o null. */
function leerBlip(buf, inicio, fin, tipo, inst) {
  const cuerpo = buf.subarray(inicio, fin);
  if (tipo === 0xf01a || tipo === 0xf01b) {
    // EMF / WMF: uid (16, o 32 si hay dos) + cabecera de 34 bytes; puede venir comprimido (deflate).
    const dosUid = (tipo === 0xf01a && inst === 0x3d5) || (tipo === 0xf01b && inst === 0x217);
    const h = dosUid ? 32 : 16;
    if (cuerpo.length < h + 34) return null;
    const compresion = cuerpo[h + 32];
    const datos = cuerpo.subarray(h + 34);
    let plano = datos;
    if (compresion === 0) {
      try {
        plano = zlib.inflateSync(datos);
      } catch {
        return null;
      }
    }
    return { formato: tipo === 0xf01a ? 'emf' : 'wmf', datos: Buffer.from(plano) };
  }
  // PNG, JPEG, DIB, TIFF: uid (16 o 32) + 1 byte de etiqueta + la imagen tal cual.
  const conDos = { 0xf01d: [0x46b, 0x6e3], 0xf01e: [0x6e1], 0xf01f: [0x7a9], 0xf029: [0x6e5] }[tipo];
  if (!conDos) return null;
  const h = (conDos.includes(inst) ? 32 : 16) + 1;
  const formato = { 0xf01d: 'jpeg', 0xf01e: 'png', 0xf01f: 'dib', 0xf029: 'tiff' }[tipo];
  return { formato, datos: Buffer.from(cuerpo.subarray(h)) };
}

/** Las imágenes del almacén del libro (BStore), por su número (pib, desde 1). */
function almacen(datosGrupo) {
  const imagenes = [];
  recorrerArt(datosGrupo, (rec) => {
    if (rec.tipo !== 0xf007) return; // FBSE: una entrada del almacén
    const b = rec.buf;
    const cRef = b.readUInt32LE(rec.inicio + 24);
    const cbName = b[rec.inicio + 33];
    const blipEn = rec.inicio + 36 + cbName;
    let imagen = null;
    if (cRef > 0 && blipEn + 8 <= rec.fin) {
      const verInst = b.readUInt16LE(blipEn);
      const tipo = b.readUInt16LE(blipEn + 2);
      const largo = b.readUInt32LE(blipEn + 4);
      imagen = leerBlip(b, blipEn + 8, Math.min(rec.fin, blipEn + 8 + largo), tipo, verInst >> 4);
    }
    imagenes.push(imagen); // se guarda aunque sea null para no correr los números
  });
  return imagenes;
}

/** Dibujos de una hoja: [{ pib, fila, col, recorte, ancla }] según sus anclas. */
function dibujosDeHoja(datosHoja) {
  const lista = [];
  let actual = null;
  recorrerArt(datosHoja, (rec) => {
    const b = rec.buf;
    if (rec.tipo === 0xf004) {
      actual = { pib: null, fila: 0, col: 0, recorte: null, ancla: null }; // SpContainer: una figura
      lista.push(actual);
    } else if (rec.tipo === 0xf00b && actual) {
      // OPT: propiedades; la 0x0104 (pib) dice qué imagen del almacén es.
      const n = rec.inst;
      for (let i = 0; i < n && rec.inicio + i * 6 + 6 <= rec.fin; i++) {
        const id = b.readUInt16LE(rec.inicio + i * 6) & 0x3fff;
        const v = b.readUInt32LE(rec.inicio + i * 6 + 2);
        if (id === 0x0104) actual.pib = v;
        // Recorte que se le hizo a la imagen en Excel (fracción 16.16 del alto/ancho): arriba, abajo, izq., der.
        else if (id >= 0x0100 && id <= 0x0103) {
          actual.recorte ??= { arriba: 0, abajo: 0, izquierda: 0, derecha: 0 };
          actual.recorte[['arriba', 'abajo', 'izquierda', 'derecha'][id - 0x0100]] = (v | 0) / 65536;
        }
      }
    } else if (rec.tipo === 0xf010 && actual && rec.fin - rec.inicio >= 18) {
      actual.col = b.readUInt16LE(rec.inicio + 2);
      actual.fila = b.readUInt16LE(rec.inicio + 6);
      // Dónde va la figura: celda inicial y final, con su corrimiento (dx en 1/1024 de la columna, dy en 1/256 de la fila).
      const u = (k) => b.readUInt16LE(rec.inicio + k);
      actual.ancla = { col1: u(2), dx1: u(4), fila1: u(6), dy1: u(8), col2: u(10), dx2: u(12), fila2: u(14), dy2: u(16) };
    }
  });
  return lista.filter((d) => d.pib);
}

/** Junta los datos de un registro con sus Continue siguientes. */
function conContinues(regs, i) {
  const partes = [regs[i].datos];
  for (let j = i + 1; j < regs.length && regs[j].tipo === CONTINUE; j++) partes.push(regs[j].datos);
  return Buffer.concat(partes);
}

export function dibujosDeFicha(buffer, nombreHoja = null) {
  let stream;
  try {
    const cfb = XLSX.CFB.read(buffer, { type: 'buffer' });
    const entrada = XLSX.CFB.find(cfb, 'Workbook') || XLSX.CFB.find(cfb, 'Book');
    if (!entrada?.content) return [];
    stream = Buffer.from(entrada.content);
  } catch {
    return []; // no es un .xls viejo (ej. .xlsx): por ahora sin dibujos
  }
  const regs = registros(stream);

  // Almacén de imágenes (en la parte global del libro).
  const grupo = [];
  const hojas = []; // { nombre, inicio }
  for (let i = 0; i < regs.length; i++) {
    const r = regs[i];
    if (r.tipo === MSODRAWINGGROUP) grupo.push(conContinues(regs, i));
    else if (r.tipo === BOUNDSHEET && r.datos.length >= 8) {
      const inicio = r.datos.readUInt32LE(0);
      const largo = r.datos[6];
      const unicode = r.datos[7] & 1;
      const nombre = unicode ? r.datos.subarray(8, 8 + largo * 2).toString('utf16le') : r.datos.subarray(8, 8 + largo).toString('latin1');
      hojas.push({ nombre, inicio });
    }
  }
  if (!grupo.length) return [];
  const imagenes = almacen(Buffer.concat(grupo));
  if (!imagenes.some(Boolean)) return [];

  // Dibujos de la hoja de la OP, con su posición.
  const hoja = hojas.find((h) => h.nombre === nombreHoja) ?? null;
  let ubicados = [];
  if (hoja) {
    const desde = regs.findIndex((r) => r.inicio === hoja.inicio && r.tipo === BOF);
    if (desde >= 0) {
      const partes = [];
      for (let i = desde + 1; i < regs.length && regs[i].tipo !== EOF; i++) {
        if (regs[i].tipo === MSODRAWING) partes.push(regs[i].datos);
      }
      if (partes.length) ubicados = dibujosDeHoja(Buffer.concat(partes));
    }
  }
  const salida = ubicados.length
    ? ubicados
        .map((d) => ({ ...imagenes[d.pib - 1], fila: d.fila, col: d.col, recorte: d.recorte, ancla: d.ancla }))
        .filter((d) => d.datos)
    : imagenes.filter(Boolean).map((d, i) => ({ ...d, fila: 0, col: i }));
  // Sin repetir la misma imagen y en orden de lectura (por filas de a 4, para que frente y espalda que van
  // casi a la misma altura queden de izquierda a derecha).
  const vistos = new Set();
  return salida
    .filter((d) => {
      const k = d.datos.length + ':' + d.datos.subarray(0, 64).toString('hex') + JSON.stringify(d.recorte);
      if (vistos.has(k)) return false;
      vistos.add(k);
      return true;
    })
    .sort((a, b) => Math.floor(a.fila / 4) - Math.floor(b.fila / 4) || a.col - b.col);
}

/**
 * Ancho / alto con que se ve la figura en la hoja (para no deformarla), según su ancla y el ancho de
 * columnas y alto de filas de la hoja de SheetJS (leída con cellStyles). null si no se puede saber.
 */
export function proporcionEnHoja(ancla, hoja) {
  if (!ancla || !hoja) return null;
  const cols = hoja['!cols'] ?? [];
  const filas = hoja['!rows'] ?? [];
  // Como lo dibuja Excel en los PC de la oficina (pantalla al 125%, 120 ppp), con la letra de la plantilla de
  // las OP: cada carácter de ancho de columna son 9 px, la fila sin alto propio 23 px y la que sí lo tiene, su
  // alto en puntos llevado a píxeles enteros. (En .xls SheetJS pone hpx igual a hpt, en puntos.)
  // Medido con Excel en 8 dibujos: la proporción da igual (±0,1%); con 7 px y 17 px salía 5-6% más ancha.
  const anchoCol = (c) => Math.round((cols[c]?.width ?? 11.43) * 9);
  const altoFila = (f) => (filas[f]?.hpt ? Math.floor((filas[f].hpt * 120) / 72) : 23);
  let w = 0;
  for (let c = ancla.col1; c < ancla.col2; c++) w += anchoCol(c);
  w += (anchoCol(ancla.col2) * Math.min(ancla.dx2, 1024)) / 1024 - (anchoCol(ancla.col1) * Math.min(ancla.dx1, 1024)) / 1024;
  let h = 0;
  for (let f = ancla.fila1; f < ancla.fila2; f++) h += altoFila(f);
  h += (altoFila(ancla.fila2) * Math.min(ancla.dy2, 256)) / 256 - (altoFila(ancla.fila1) * Math.min(ancla.dy1, 256)) / 256;
  return w > 4 && h > 4 ? w / h : null;
}
