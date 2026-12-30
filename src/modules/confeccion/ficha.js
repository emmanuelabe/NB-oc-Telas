// Ficha de trabajo que ve Confección: la final de Corte, sin precios de telas ni tiempos de Corte.
import { sinPrecios } from '@/lib/trabajo';
import { fichaParaImprimir } from '@/lib/ficha';
import { obtenerOrdenTrabajo } from '@/modules/ordenes-trabajo/service';
import { obtenerOrdenCorte } from '@/modules/ordenes-corte/service';

/** null si la orden no existe o Corte todavía no la termina. */
export async function fichaDeConfeccion(id) {
  const orden = await obtenerOrdenTrabajo(id);
  if (orden?.estado !== 'FINALIZADA') return null;
  const hoja = orden.ordenCorte ? await obtenerOrdenCorte(orden.ordenCorte.id) : null;
  return fichaParaImprimir(sinPrecios(orden), hoja);
}
