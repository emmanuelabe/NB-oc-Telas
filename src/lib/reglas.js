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
 * El valor a pagar = suma de (metros recibidos × precio por metro) de las telas recibidas.
 * @param lineas [{ subtotal, subtotalRecibido, resultado }] resultado = 'ACEPTADA' | 'DEVUELTA' | null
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
  // Se paga lo recibido. El subtotal pedido solo se usa si el pedido no tiene verificación de llegada.
  const valor = (l) => (l.subtotalRecibido ?? l.subtotal);
  const valorAPagar = definido ? redondear(lineas.reduce((s, l, i) => s + (porLinea[i] ? valor(l) : 0), 0)) : null;
  return { porLinea, valorAPagar };
}

/**
 * Metros de una tela verificada: llegados (todos los rollos), devueltos (rollos devueltos) y
 * recibidos (los que se quedan). rollos = [{ metraje, devuelto }]
 */
export function metrosRollos(rollos = []) {
  const llegados = redondear(rollos.reduce((s, r) => s + Number(r.metraje), 0));
  const devueltos = redondear(rollos.filter((r) => r.devuelto).reduce((s, r) => s + Number(r.metraje), 0));
  return { llegados, devueltos, recibidos: redondear(llegados - devueltos), rollosDevueltos: rollos.filter((r) => r.devuelto).length };
}

/**
 * Valor a pagar de una tela que ya llegó: los metros que se quedan × precio, sean menos o más de
 * los pedidos (sin los rollos devueltos).
 */
export const subtotalRecibido = (precio, rollos = []) => calcularSubtotal(metrosRollos(rollos).recibidos, precio);

/** Desde cuándo se paga por los metros recibidos (hora de Colombia). */
const PAGO_POR_RECIBIDO_DESDE = Date.parse('2026-12-22T15:06:00-05:00');

/**
 * Valor a pagar de una tela según cuándo quedó recibido el pedido. Los recibidos antes de la regla
 * conservan su valor: el subtotal pedido (null) o, si la tela quedó incompleta (rollos devueltos o
 * parcialidad), los metros recibidos sin pasar de los pedidos.
 * @param definidoEn fecha del último cambio de estado del pedido
 */
export function subtotalAPagar({ metraje, precio, rollos = [], parcial = false, definidoEn }) {
  if (definidoEn && new Date(definidoEn).getTime() >= PAGO_POR_RECIBIDO_DESDE) return subtotalRecibido(precio, rollos);
  const { recibidos, rollosDevueltos } = metrosRollos(rollos);
  if (!parcial && rollosDevueltos === 0) return null;
  return calcularSubtotal(Math.min(recibidos, Number(metraje)), precio);
}

/** Qué pasó con cada tela al definir un pedido "Pendiente por verificación". */
export const DECISIONES_TELA = { SE_QUEDA: 'Se queda', DEVUELTA: 'Se devolvió', NO_LLEGO: 'No llegó' };

/**
 * Pedido "Pendiente por verificación" que se define como recibido: cómo queda según lo que se
 * responda de cada tela. Solo se pagan y entran al inventario las que se quedan.
 * - Todas se quedan completas -> Recibida. Se queda solo una parte -> Recibida parcialmente.
 * - Ninguna se queda, o falta responder alguna -> estado null (no se puede guardar así).
 * Una tela que se queda con menos metros que el mínimo de la tolerancia es parcial.
 * @param telas [{ metraje, precio, rollos: [{ metraje, devuelto }], resultado, justificacionParcial }]
 * @param decisiones ['SE_QUEDA' | 'DEVUELTA' | 'NO_LLEGO' | ''] en el mismo orden
 */
export function definirPedido(telas, decisiones) {
  const lineas = telas.map((t, i) => {
    if (decisiones[i] !== 'SE_QUEDA') return { seQueda: false, parcial: false, valor: 0, metros: 0 };
    // Si estaba como devuelta y se queda, entran todos sus rollos; si ya estaba aceptada, no cambia nada.
    const rollos = t.resultado === 'ACEPTADA' ? t.rollos : t.rollos.map((r) => ({ ...r, devuelto: false }));
    const { recibidos, rollosDevueltos } = metrosRollos(rollos);
    const incompleta = Boolean(t.justificacionParcial) || recibidos < evaluarTolerancia(t.metraje, recibidos).minimo;
    const valor = subtotalRecibido(t.precio, rollos);
    return { seQueda: true, parcial: incompleta || rollosDevueltos > 0, incompleta, valor, metros: recibidos };
  });
  const completo = telas.length > 0 && telas.every((_, i) => DECISIONES_TELA[decisiones[i]]);
  const algunaSeQueda = lineas.some((l) => l.seQueda);
  const estado = !completo || !algunaSeQueda ? null : lineas.every((l) => l.seQueda && !l.parcial) ? 'RECIBIDA' : 'RECIBIDA_PARCIAL';
  return { lineas, completo, algunaSeQueda, estado, valorAPagar: redondear(lineas.reduce((s, l) => s + l.valor, 0)) };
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
export function armarJustificacionDevolucion(devueltas, comentario = '', parcial = '') {
  const partes = devueltas.map((t) => {
    const motivo = MOTIVOS_DEVOLUCION[t.motivo] ?? 'Sin motivo';
    const razones = String(t.razones ?? '').trim();
    return `${t.referencia} (${motivo})${razones ? `: ${razones}` : ''}`;
  });
  let texto = partes.length ? `Telas devueltas: ${partes.join('; ')}.` : '';
  const incompletas = String(parcial ?? '').trim();
  if (incompletas) texto += `${texto ? '\n' : ''}Rollos devueltos / parcialidad:\n${incompletas}`;
  const extra = String(comentario ?? '').trim();
  if (extra) texto += `${texto ? '\n' : ''}Comentario: ${extra}`;
  return texto;
}

/**
 * Categoría (tipo) de una tela a partir de su nombre: sin tildes, en minúscula y con guiones.
 * "Lana" y "lana " son la misma categoría; "Algodón Pima" -> "algodon-pima".
 * (La categoría es el nombre de la tela; dentro de ella cada tela se distingue por su color.)
 */
export function slugTipo(nombre) {
  return String(nombre ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'sin-nombre';
}

/**
 * Contenido del código QR de una categoría de tela. Un mismo QR para todas las telas del tipo.
 * Si hay dirección de la página (APP_URL), el QR abre el resumen de la categoría al escanearlo
 * con el celular; si no, lleva solo el código, ej.: "NB-TIPO:lana".
 */
export const PREFIJO_QR_TIPO = 'NB-TIPO:';
export function codigoQrTipo(slug, appUrl = '') {
  const base = String(appUrl ?? '').trim().replace(/\/+$/, '');
  return base ? `${base}/telas/tipo/${slug}` : `${PREFIJO_QR_TIPO}${slug}`;
}

/**
 * Código QR de una tela dentro de un pedido (línea de la orden de compra): distingue la tela
 * (referencia + color) y el pedido. Ej.: "NB-PED:57". Al escanearlo se ve la tela y el pedido.
 */
export const PREFIJO_QR_PEDIDO = 'NB-PED:';
export const codigoQrPedido = (ordenDetalleId) => `${PREFIJO_QR_PEDIDO}${ordenDetalleId}`;

/** Código QR de un rollo (de la verificación): se registra una sola vez. Ej.: "NB-ROLLO:340". */
export const PREFIJO_QR_ROLLO = 'NB-ROLLO:';
export const codigoQrRollo = (rolloId) => `${PREFIJO_QR_ROLLO}${rolloId}`;

/** Código QR de un rollo solicitado sin orden de compra. Ej.: "NB-SOC:3". */
export const PREFIJO_QR_SIN_OC = 'NB-SOC:';
export const codigoQrSinOc = (rolloSinOcId) => `${PREFIJO_QR_SIN_OC}${rolloSinOcId}`;

/** Código QR de una tela en su color (referencia + color), sin pedido. Ej.: "NB-COLOR:12". */
export const PREFIJO_QR_COLOR = 'NB-COLOR:';
export const codigoQrColor = (telaId) => `${PREFIJO_QR_COLOR}${telaId}`;

/**
 * Interpreta lo que leyó el escáner (cámara o pistola):
 *  - "NB-ROLLO:340"                           -> { rolloId: 340 }        (un rollo de un pedido)
 *  - "NB-SOC:3"                               -> { rolloSinOcId: 3 }     (rollo solicitado sin OC)
 *  - "R-00340" / "SOC-00003" (código de barras de la etiqueta) -> lo mismo que su QR
 *  - "NB-PED:57"                              -> { ordenDetalleId: 57 }  (tela de un pedido)
 *  - "NB-COLOR:12"                            -> { telaId: 12 }          (tela en su color)
 *  - "NB-TIPO:lana" o ".../telas/tipo/lana"  -> { tipo: 'lana' }       (QR de la tela, sin pedido)
 *  - "NB-TELA:LAT-ROJO" (etiquetas antiguas)  -> { referencia: 'LAT-ROJO' }
 *  - cualquier otro texto (escrito a mano)    -> { referencia: TEXTO }
 * Es tolerante con pistolas configuradas con otro teclado, que cambian ":" o "/" por otros
 * caracteres (ej. "NB'PEDÑ57").
 */
export function leerCodigoQr(texto) {
  const t = String(texto ?? '').trim();
  if (!t) return null;
  const rollo = t.match(/^NB.ROLLO.(\d+)$/i) ?? t.match(/^R\W?0*(\d+)$/i);
  if (rollo) return { rolloId: Number(rollo[1]) };
  const sinOc = t.match(/^NB.SOC.(\d+)$/i) ?? t.match(/^SOC\W?0*(\d+)$/i);
  if (sinOc) return { rolloSinOcId: Number(sinOc[1]) };
  const pedido = t.match(/^NB.PED.(\d+)$/i);
  if (pedido) return { ordenDetalleId: Number(pedido[1]) };
  const color = t.match(/^NB.COLOR.(\d+)$/i);
  if (color) return { telaId: Number(color[1]) };
  const tipo = t.match(/^NB.TIPO.(.+)$/i) ?? t.match(/TELAS.TIPO.([^?#\s]+)/i);
  if (tipo) return { tipo: slugTipo(tipo[1]) };
  const tela = t.match(/^NB.TELA.(.+)$/i);
  if (tela) return { referencia: tela[1].trim().toUpperCase() };
  return { referencia: t.toUpperCase() };
}

/**
 * Indica si los rollos de una tela verificada entran al inventario (y por eso se escanean):
 * pedido recibido (todas sus telas) o, en recibido parcial / pendiente por verificación,
 * solo las telas aceptadas. Las devueltas y anuladas no entran.
 * (La misma regla está en el SQL de src/modules/inventario/service.js.)
 */
export function entraAInventario(estadoOrden, resultadoTela) {
  if (estadoOrden === 'RECIBIDA') return true;
  if (estadoOrden === 'RECIBIDA_PARCIAL' || estadoOrden === 'POR_VERIFICAR') return resultadoTela === 'ACEPTADA';
  return false;
}

/** Color de una tela con mayúscula inicial en cada palabra: " verde  AGUA " -> "Verde Agua" (vacío -> null). */
export function normalizarColor(color) {
  const limpio = String(color ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  return limpio ? limpio.replace(/(^|\s)(\p{L})/gu, (m) => m.toUpperCase()) : null;
}
