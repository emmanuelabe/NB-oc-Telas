// Código de barras Code 128 (juego B) en SVG, para las pistolas lectoras que solo leen códigos
// de barras (no QR). Se genera aquí mismo, sin librerías: el contenido lo controlamos nosotros.

// Anchos (barra, espacio, barra, ...) de los 107 símbolos de Code 128.
const PATRONES = (
  '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 ' +
  '123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 ' +
  '232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 ' +
  '313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 ' +
  '111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 ' +
  '111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 ' +
  '114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112'
).split(' ');
const INICIO_B = 104;
const ALTO = 40; // en módulos
const MARGEN = 10; // zona en blanco a cada lado (la pide el estándar)

/** Barras y espacios de un texto (solo caracteres ASCII imprimibles), con su dígito de control. */
function codigos(texto) {
  const valores = [...texto].map((c) => {
    const n = c.charCodeAt(0);
    if (n < 32 || n > 126) throw new Error(`Carácter no válido para código de barras: "${c}"`);
    return n - 32;
  });
  const control = valores.reduce((s, v, i) => s + v * (i + 1), INICIO_B) % 103;
  return [INICIO_B, ...valores, control, 106];
}

/** Anchos seguidos (barra, espacio, barra, ...) de todo el código, sin las zonas en blanco. */
export const barrasPatron = (texto) => codigos(String(texto)).map((c) => PATRONES[c]).join('');

/** Devuelve el código de barras como texto SVG (nítido al imprimir a cualquier tamaño). */
export function barrasSvg(texto) {
  let x = MARGEN;
  const rects = [];
  for (const c of codigos(String(texto))) {
    [...PATRONES[c]].forEach((w, i) => {
      if (i % 2 === 0) rects.push(`<rect x="${x}" y="0" width="${w}" height="${ALTO}"/>`);
      x += Number(w);
    });
  }
  const ancho = x + MARGEN;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ancho} ${ALTO}" preserveAspectRatio="none" shape-rendering="crispEdges">` +
    `<rect width="${ancho}" height="${ALTO}" fill="#fff"/><g fill="#000">${rects.join('')}</g></svg>`
  );
}
