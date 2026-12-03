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
