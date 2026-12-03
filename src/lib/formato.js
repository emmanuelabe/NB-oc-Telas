// Utilidades de formato compartidas por servidor y navegador.

const moneda = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const numero = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });

export const formatoMoneda = (valor) => moneda.format(Number(valor) || 0);
export const formatoNumero = (valor) => numero.format(Number(valor) || 0);
export const numeroOC = (id) => `OC-${String(id).padStart(5, '0')}`;

/** Fecha de hoy en Colombia como "AAAA-MM-DD". */
export function fechaHoy() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
}

const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;
export const esFechaValida = (texto) => typeof texto === 'string' && FECHA_RE.test(texto) && !isNaN(Date.parse(texto));

/** "AAAA-MM-DD" -> Date en UTC para columnas DATE. */
export const aFechaDB = (texto) => (esFechaValida(texto) ? new Date(`${texto}T00:00:00.000Z`) : undefined);

/** Date de columna DATE -> "AAAA-MM-DD". */
export const deFechaDB = (fecha) => fecha.toISOString().slice(0, 10);

export const ESTADOS_ORDEN = {
  PENDIENTE: 'Pendiente',
  RECIBIDA: 'Recibida',
  ANULADA: 'Anulada',
};
