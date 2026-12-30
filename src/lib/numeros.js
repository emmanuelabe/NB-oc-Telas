// Números escritos a la colombiana: punto de miles y coma decimal. Lo usan los formularios y el servidor.

/**
 * Lee un número como lo escribe la gente: "1.200" → 1200, "24.900" → 24900, "1.234,5" → 1234.5,
 * "12,5" → 12.5 y "12.5" → 12.5. Vacío → null; si no es un número → NaN.
 * Un punto con 3 cifras o más detrás es de miles ("1.200"); con 1 o 2 es decimal ("12.5"),
 * salvo que empiece por 0 ("0.125").
 */
export function leerNumero(valor) {
  if (typeof valor === 'number') return valor;
  let t = String(valor ?? '').replace(/\s/g, '');
  if (!t) return null;
  if (!/^-?(\d[\d.]*(,\d*)?|[.,]\d+)$/.test(t)) return NaN;
  const puntos = t.split('.').length - 1;
  if (t.includes(',') || puntos > 1) t = t.replace(/\./g, '').replace(',', '.');
  else if (puntos === 1 && /^-?\d+\.\d{3,}$/.test(t) && !/^-?0+\./.test(t)) t = t.replace('.', '');
  return Number(t);
}

const formato = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });

/** Número para mostrar en un campo: 1200 → "1.200"; 12.5 → "12,5"; vacío → "". */
export function escribirNumero(valor) {
  if (valor === '' || valor === null || valor === undefined) return '';
  const n = Number(valor);
  return Number.isFinite(n) ? formato.format(n) : String(valor);
}

/** Número de registro que llega en una dirección o un formulario ("12" → 12); null si no puede ser uno. */
export function idValido(valor) {
  const n = Number(valor);
  return Number.isInteger(n) && n > 0 && n <= 2147483647 ? n : null;
}
