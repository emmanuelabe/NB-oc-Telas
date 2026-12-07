// Generación de códigos QR en el servidor (librería "qrcode").
import QRCode from 'qrcode';
import { codigoQrTipo, codigoQrPedido, codigoQrColor, codigoQrRollo, codigoQrSinOc } from './reglas';

/** Devuelve el QR como texto SVG (se ve nítido al imprimir a cualquier tamaño). */
export function qrSvg(texto) {
  return QRCode.toString(texto, { type: 'svg', errorCorrectionLevel: 'M', margin: 1, color: { dark: '#000000', light: '#ffffff' } });
}

/** Contenido del QR de una categoría de tela (usa APP_URL del .env si está definida). */
export const contenidoQrTipo = (slug) => codigoQrTipo(slug, process.env.APP_URL);

/** QR (SVG) de una categoría de tela. */
export const qrTipoSvg = (slug) => qrSvg(contenidoQrTipo(slug));

/** QR (SVG) de una tela dentro de un pedido (línea de la orden de compra). */
export const qrPedidoSvg = (ordenDetalleId) => qrSvg(codigoQrPedido(ordenDetalleId));

/** QR (SVG) de una tela en su color (referencia + color). */
export const qrColorSvg = (telaId) => qrSvg(codigoQrColor(telaId));

/** QR (SVG) de un rollo (se registra una sola vez al escanearlo). */
export const qrRolloSvg = (rolloId) => qrSvg(codigoQrRollo(rolloId));

/** QR (SVG) de un rollo solicitado sin orden de compra. */
export const qrSinOcSvg = (rolloSinOcId) => qrSvg(codigoQrSinOc(rolloSinOcId));
