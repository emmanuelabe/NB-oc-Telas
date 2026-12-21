// Etiqueta de un rollo con QR sin orden de compra: lo que dice el sticker. La usan la página de
// QR sin OC (para mostrarla) y la acción de Solicitar (para mandarla de una vez a la Brother).
import { formatoNumero } from '@/lib/formato';

/**
 * { codigo, tipo, color, lineas } de un rollo sin OC (r = fila de listarRollosSinOc). Si el rollo o
 * su tela tienen ubicación (ej. la del inventario del Drive), va en el sticker: es solo informativa.
 */
export function etiquetaSinOc(tela, r, ubicacionTela = null) {
  const ubicacion = r.ubicacion || ubicacionTela;
  return {
    codigo: r.codigo,
    tipo: tela.referencia,
    color: tela.color ?? '',
    lineas: [
      `ID ${r.codigo}`,
      'QR solicitado sin OC',
      r.metraje !== null ? `${formatoNumero(r.metraje)} m` : tela.nombre,
      ...(ubicacion ? [`Ubic. ${ubicacion}`] : []),
    ],
  };
}

/** Ubicación de la tela en el inventario del Drive (la de su entrada más reciente), o null. */
export const ubicacionDeTela = (saldos, telaId) => saldos[telaId]?.ubicaciones?.[0] ?? null;
