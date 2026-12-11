// Generación de códigos QR en el servidor (librería "qrcode").
import QRCode from 'qrcode';
import { codigoQrRollo, codigoQrSinOc } from './reglas';

/** Devuelve el QR como texto SVG (se ve nítido al imprimir a cualquier tamaño). */
export function qrSvg(texto) {
  return QRCode.toString(texto, { type: 'svg', errorCorrectionLevel: 'M', margin: 1, color: { dark: '#000000', light: '#ffffff' } });
}

// Solo hay QR por rollo: los de tela, color y pedido se quitaron (los ya impresos se siguen leyendo).

/** QR (SVG) de un rollo (se registra una sola vez al escanearlo). */
export const qrRolloSvg = (rolloId) => qrSvg(codigoQrRollo(rolloId));

/** QR (SVG) de un rollo solicitado sin orden de compra. */
export const qrSinOcSvg = (rolloSinOcId) => qrSvg(codigoQrSinOc(rolloSinOcId));
