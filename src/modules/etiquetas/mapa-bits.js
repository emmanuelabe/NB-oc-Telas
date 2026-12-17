// Dibuja el QR y el código de barras de cada sticker como una imagen en blanco y negro (BMP de
// 1 bit), lista para que el script de la Brother la pegue de un solo golpe. Antes el script los
// dibujaba cuadrito por cuadrito, y eso era lo más lento cuando se imprimían muchos stickers.
import QRCode from 'qrcode';

const PUNTOS_POR_MM = 300 / 25.4; // la QL-800 imprime a 300 puntos por pulgada

/**
 * BMP de 1 bit (negro = true) a partir de una función pinta(x, y). Va en base64 para viajar en el JSON.
 * Las filas del BMP van de abajo hacia arriba y cada una ocupa un múltiplo de 4 bytes.
 */
export function bmp1Bit(ancho, alto, pinta) {
  const bytesFila = Math.ceil(ancho / 32) * 4;
  const inicioDatos = 14 + 40 + 8;
  const total = inicioDatos + bytesFila * alto;
  const b = Buffer.alloc(total);
  b.write('BM', 0, 'ascii');
  b.writeUInt32LE(total, 2);
  b.writeUInt32LE(inicioDatos, 10);
  b.writeUInt32LE(40, 14); // tamaño de este encabezado
  b.writeInt32LE(ancho, 18);
  b.writeInt32LE(alto, 22);
  b.writeUInt16LE(1, 26); // planos
  b.writeUInt16LE(1, 28); // bits por punto
  b.writeUInt32LE(bytesFila * alto, 34);
  b.writeInt32LE(11811, 38); // 300 ppp en puntos por metro (informativo)
  b.writeInt32LE(11811, 42);
  b.writeUInt32LE(2, 46); // colores en la paleta
  // Paleta: 0 = negro, 1 = blanco (así un byte en 0xFF es todo blanco).
  b.writeUInt32LE(0x00000000, 54);
  b.writeUInt32LE(0x00ffffff, 58);
  b.fill(0xff, inicioDatos);
  for (let y = 0; y < alto; y++) {
    const fila = inicioDatos + (alto - 1 - y) * bytesFila;
    for (let x = 0; x < ancho; x++) {
      if (pinta(x, y)) b[fila + (x >> 3)] &= ~(0x80 >> (x & 7));
    }
  }
  return b.toString('base64');
}

/**
 * QR con 1 módulo de margen (igual que en pantalla), de unos `mm` de lado a 300 ppp.
 * Cada módulo queda de un número entero de puntos, para que salga nítido.
 */
export function qrBmp(contenido, mm = 41) {
  const { modules } = QRCode.create(contenido, { errorCorrectionLevel: 'M' });
  const n = modules.size;
  const lado = n + 2;
  const f = Math.max(1, Math.round((mm * PUNTOS_POR_MM) / lado));
  return bmp1Bit(lado * f, lado * f, (x, y) => {
    const mx = Math.floor(x / f) - 1;
    const my = Math.floor(y / f) - 1;
    return mx >= 0 && my >= 0 && mx < n && my < n && modules.get(my, mx);
  });
}

/**
 * Barras del Code 128 (sin las zonas en blanco), a partir de los anchos "2122…" de barrasPatron.
 * Devuelve { bmp, modulos }: modulos es el ancho total en módulos (para ubicarlo en el sticker).
 */
export function barrasBmp(patron, mm = 62) {
  const anchos = [...String(patron)].map(Number);
  const modulos = anchos.reduce((s, w) => s + w, 0);
  const f = Math.max(1, Math.round((mm * PUNTOS_POR_MM) / (modulos + 20)));
  const negro = new Uint8Array(modulos);
  let x = 0;
  anchos.forEach((w, i) => {
    if (i % 2 === 0) negro.fill(1, x, x + w);
    x += w;
  });
  return { bmp: bmp1Bit(modulos * f, 8, (px) => negro[Math.floor(px / f)] === 1), modulos };
}
