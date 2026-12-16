// Etiqueta de un rollo con QR sin orden de compra: lo que dice el sticker. La usan la página de
// QR sin OC (para mostrarla) y la acción de Solicitar (para mandarla de una vez a la Brother).
import { formatoNumero } from '@/lib/formato';

/** { codigo, tipo, color, lineas } de un rollo sin OC (r = fila de listarRollosSinOc). */
export function etiquetaSinOc(tela, r) {
  return {
    codigo: r.codigo,
    tipo: tela.referencia,
    color: tela.color ?? '',
    lineas: [`ID ${r.codigo}`, 'QR solicitado sin OC', r.metraje !== null ? `${formatoNumero(r.metraje)} m` : tela.nombre],
  };
}
