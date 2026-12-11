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
  CORTE: 'Administrador de corte',
};

export const RESULTADOS_RECEPCION = {
  ACEPTADA: 'Aceptada',
  DEVUELTA: 'Devuelta',
  PARCIAL: 'Recibida parcialmente', // aceptada, pero con rollos devueltos o menos metros de lo pedido
};

/** Texto para comparar en búsquedas: sin tildes y en minúscula ("Algodón" -> "algodon"). */
export const normalizarBusqueda = (t) =>
  String(t ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** Resultado que se muestra de una tela: "PARCIAL" si se aceptó pero no completa. */
export const resultadoTela = (resultado, parcial) => (resultado === 'ACEPTADA' && parcial ? 'PARCIAL' : resultado);

export const MOTIVOS_DEVOLUCION = {
  FUERA_TOLERANCIA: 'Metraje fuera de tolerancia',
  DEFECTOS: 'Defectos de calidad',
  COLOR: 'Color o tono diferente',
  REFERENCIA: 'Referencia equivocada',
  NO_LLEGO: 'No llegó',
  OTRO: 'Otro',
};

/** Por qué se devuelve un rollo (en "Se recibe parcialmente"). */
export const MOTIVOS_ROLLO = {
  POCO_METRAJE: 'Poco metraje',
  DESTINTADO: 'Destintado',
  REFERENCIA: 'No era la referencia',
  COLOR: 'Color o tono diferente',
  DEFECTOS: 'Defectos (manchas, rotos, hilos)',
  OTRO: 'Otro',
};
/** Motivo de devolución de la tela que corresponde a cada motivo de rollo. */
export const MOTIVO_TELA_DE_ROLLO = {
  POCO_METRAJE: 'FUERA_TOLERANCIA',
  DESTINTADO: 'COLOR',
  REFERENCIA: 'REFERENCIA',
  COLOR: 'COLOR',
  DEFECTOS: 'DEFECTOS',
  OTRO: 'OTRO',
};
/** Texto del motivo de un rollo: "Poco metraje" u "Otro: …". */
export const textoMotivoRollo = (motivo, otro = '') =>
  motivo === 'OTRO' ? `Otro${String(otro).trim() ? `: ${String(otro).trim()}` : ''}` : MOTIVOS_ROLLO[motivo] ?? '';

/** Cargos del personal de corte. */
// Cargos del personal de corte (uno por subproceso, más el encargado y el auxiliar).
export const CARGOS_CORTE = ['Encargado de corte', 'Trazador', 'Extendedor', 'Cortador', 'Tiquetero', 'Auxiliar de corte'];

export const ESTADOS_ORDEN = {
  PENDIENTE: 'Pendiente',
  POR_VERIFICAR: 'Pendiente por verificación',
  RECIBIDA: 'Recibida',
  RECIBIDA_PARCIAL: 'Recibida parcialmente',
  DEVUELTA: 'Devuelta',
  ANULADA: 'Anulada',
};

/**
 * Cambios de estado manuales permitidos (todos exigen justificación).
 * Los demás movimientos los hace la verificación de llegada.
 * - Pendiente (por llegar): solo se puede anular.
 * - Pendiente por verificación: se decide si se recibe (todo o una parte) o se devuelve.
 * - Recibida, Recibida parcialmente, Devuelta y Anulada: permanentes.
 */
export const TRANSICIONES_MANUALES = {
  PENDIENTE: ['ANULADA'],
  POR_VERIFICAR: ['RECIBIDA', 'RECIBIDA_PARCIAL', 'DEVUELTA'],
  RECIBIDA: [],
  RECIBIDA_PARCIAL: [],
  DEVUELTA: [],
  ANULADA: [],
};

/** Estados permanentes: una vez asignados, no se pueden cambiar. */
export const ESTADOS_FINALES = ['RECIBIDA', 'RECIBIDA_PARCIAL', 'DEVUELTA', 'ANULADA'];
/** Estados a los que se puede llegar con un cambio manual. */
export const ESTADOS_DESTINO_MANUAL = ['RECIBIDA', 'RECIBIDA_PARCIAL', 'DEVUELTA', 'ANULADA'];

/**
 * Al verificar: si todo cuadra el pedido queda RECIBIDA automáticamente.
 * Si algo no cuadra, el verificador debe escoger uno de estos.
 */
export const ESTADOS_RECEPCION_CON_PROBLEMA = ['RECIBIDA_PARCIAL', 'POR_VERIFICAR', 'DEVUELTA'];

/** Cómo se muestra una tela: su referencia y, si tiene, su color. Ej.: "JACQUARD · Azul". */
export const refConColor = (referencia, color) => (color ? `${referencia} · ${color}` : referencia);

/** ID visible de un rollo que llegó en un pedido. Ej.: R-00012 */
export const idRollo = (id) => `R-${String(id).padStart(5, '0')}`;
/** ID visible de un rollo con QR solicitado sin orden de compra. Ej.: SOC-00003 */
export const idRolloSinOc = (id) => `SOC-${String(id).padStart(5, '0')}`;
