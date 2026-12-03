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

/** Fecha y hora en hora de Colombia, ej.: "3/12/26, 1:21 p. m." */
const fechaHora = new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', dateStyle: 'short', timeStyle: 'short' });
export const formatoFechaHora = (fecha) => fechaHora.format(new Date(fecha));

/** "AAAA-MM-DD" -> Date en UTC para columnas DATE. */
export const aFechaDB = (texto) => (esFechaValida(texto) ? new Date(`${texto}T00:00:00.000Z`) : undefined);

/** Date de columna DATE -> "AAAA-MM-DD". */
export const deFechaDB = (fecha) => fecha.toISOString().slice(0, 10);

export const ROLES = {
  ADMIN: 'Administrador',
  USUARIO: 'Compras',
  VERIFICADOR: 'Verificador',
};

export const RESULTADOS_RECEPCION = {
  ACEPTADA: 'Aceptada',
  DEVUELTA: 'Devuelta',
};

export const MOTIVOS_DEVOLUCION = {
  FUERA_TOLERANCIA: 'Metraje fuera de tolerancia',
  DEFECTOS: 'Defectos de calidad',
  COLOR: 'Color o tono diferente',
  REFERENCIA: 'Referencia equivocada',
  NO_LLEGO: 'No llegó',
  OTRO: 'Otro',
};

export const ESTADOS_ORDEN = {
  PENDIENTE: 'Pendiente',
  POR_VERIFICAR: 'Pendiente por verificación',
  RECIBIDA: 'Recibida',
  DEVUELTA: 'Devuelta',
  ANULADA: 'Anulada',
};

/** Estados permanentes: una vez asignados, no se pueden cambiar. */
export const ESTADOS_FINALES = ['DEVUELTA'];
/** Estados que se pueden escoger a mano en el detalle de la orden. */
export const ESTADOS_EDITABLES = ['PENDIENTE', 'POR_VERIFICAR', 'RECIBIDA', 'DEVUELTA', 'ANULADA'];
/** Estados que solo se pueden poner si el pedido ya fue verificado. */
export const ESTADOS_SOLO_VERIFICADOS = ['POR_VERIFICAR', 'DEVUELTA'];
/** Estados que exigen justificación. */
export const ESTADOS_CON_JUSTIFICACION = ['ANULADA', 'DEVUELTA'];
/**
 * Al verificar: si todo cuadra el pedido queda RECIBIDA automáticamente.
 * Si algo no cuadra, el verificador debe escoger uno de estos.
 */
export const ESTADOS_RECEPCION_CON_PROBLEMA = ['POR_VERIFICAR', 'DEVUELTA'];
