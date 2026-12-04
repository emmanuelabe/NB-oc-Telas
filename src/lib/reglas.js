import { MOTIVOS_DEVOLUCION } from './formato';

// Reglas de negocio compartidas por el navegador y el servidor.
// Si cambia la política de la empresa, solo se cambia aquí.

/** Tolerancia aceptada entre lo pedido y lo que llega (20 % = 0.20). */
export const TOLERANCIA = 0.2;

export const redondear = (n) => Math.round(n * 100) / 100;

/** Rango aceptable de metros para lo pedido y si lo llegado está dentro. */
export function evaluarTolerancia(pedido, llegado) {
  const minimo = redondear(pedido * (1 - TOLERANCIA));
  const maximo = redondear(pedido * (1 + TOLERANCIA));
  return { minimo, maximo, dentro: llegado >= minimo && llegado <= maximo };
}

/** Valor de una línea de la OC: metraje × precio por metro. */
export const calcularSubtotal = (metraje, precio) => redondear((Number(metraje) || 0) * (Number(precio) || 0));

/**
 * Qué telas se reciben (se pagan) según el estado del pedido y el resultado de la verificación:
 * - Recibida: todas.
 * - Recibida parcialmente: solo las aceptadas en la verificación.
 * - Devuelta / Anulada: ninguna (no se paga nada).
 * - Pendiente / Pendiente por verificación: aún por definir (null).
 * El valor a pagar = suma de (metros pedidos × precio por metro) de las telas recibidas.
 * @param lineas [{ subtotal, resultado }] resultado = 'ACEPTADA' | 'DEVUELTA' | null
 */
export function calcularPago(estado, lineas) {
  const recibida = (linea) => {
    if (estado === 'RECIBIDA') return true;
    if (estado === 'RECIBIDA_PARCIAL') return linea.resultado === 'ACEPTADA';
    if (estado === 'DEVUELTA' || estado === 'ANULADA') return false;
    return null;
  };
  const porLinea = lineas.map(recibida);
  const definido = porLinea.every((r) => r !== null);
  const valorAPagar = definido ? redondear(lineas.reduce((s, l, i) => s + (porLinea[i] ? l.subtotal : 0), 0)) : null;
  return { porLinea, valorAPagar };
}

/** Prefijo sugerido para el N° de OC a partir del nombre del proveedor: "Fatelares" -> "FAT". */
export function generarPrefijo(nombre) {
  const limpio = String(nombre)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // quita tildes (Ñ -> N)
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
    .slice(0, 3);
  return limpio.length >= 2 ? limpio : 'PRV';
}

/** N° de OC: prefijo del proveedor + consecutivo de 4 dígitos, ej.: FAT-0001. */
export const formatearNumeroOC = (prefijo, consecutivo) => `${prefijo}-${String(consecutivo).padStart(4, '0')}`;

/** Formato válido de un prefijo: 2 a 6 letras o números en mayúscula. */
export const PREFIJO_RE = /^[A-Z0-9]{2,6}$/;

/**
 * Justificación del pedido armada con las razones de cada tela devuelta, para no escribirla dos veces.
 * Ej.: "Telas devueltas: MORADO (Metraje fuera de tolerancia): faltan 10 m."
 * @param devueltas [{ referencia, motivo, razones }]
 * @param comentario texto adicional opcional
 */
export function armarJustificacionDevolucion(devueltas, comentario = '') {
  const partes = devueltas.map((t) => {
    const motivo = MOTIVOS_DEVOLUCION[t.motivo] ?? 'Sin motivo';
    const razones = String(t.razones ?? '').trim();
    return `${t.referencia} (${motivo})${razones ? `: ${razones}` : ''}`;
  });
  let texto = partes.length ? `Telas devueltas: ${partes.join('; ')}.` : '';
  const extra = String(comentario ?? '').trim();
  if (extra) texto += `${texto ? '\n' : ''}Comentario: ${extra}`;
  return texto;
}
