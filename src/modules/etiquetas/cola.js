// Cola de solicitudes de impresión de etiquetas (tabla impresiones_etiquetas).
// Desde cualquier celular o PC se crea una solicitud PENDIENTE y se imprime en la Brother del
// PC OPERACIONES (por USB), en orden de llegada.
// Lo recomendado es el agente de impresión (npm run impresion:agente): no depende de la app, vigila
// varias bases a la vez y revisa cada segundo. Esta cola dentro de la app queda para quien no lo usa:
// corre solo en Windows y se apaga con COLA_IMPRESION=apagada (ponerla donde corra el agente o
// donde no haya Brother).
import { prisma } from '@/lib/prisma';
import { imprimirEnBrother } from './brother';
import { marcarInterrumpidas, procesarPendientes } from './procesar';

const CADA = 3000; // ms entre revisiones

// Un solo estado por proceso (Next puede cargar este archivo más de una vez).
const cola = (globalThis.__colaImpresionEtiquetas ??= { iniciada: false, trabajando: false, otraVez: false });

/** Arranca la cola. Solo en Windows (donde está la Brother) y si no se apagó con COLA_IMPRESION=apagada. */
export async function iniciarColaImpresion() {
  if (cola.iniciada) return;
  if (process.platform !== 'win32' || process.env.COLA_IMPRESION === 'apagada') return;
  cola.iniciada = true;
  try {
    await marcarInterrumpidas(prisma);
  } catch (e) {
    console.error('[cola impresión] no se pudo revisar la cola:', e?.message);
  }
  setInterval(despertarColaImpresion, CADA).unref?.();
  console.log('[cola impresión] lista: las solicitudes de etiquetas se imprimen en este computador.');
  despertarColaImpresion();
}

/** Imprime todo lo pendiente, una solicitud a la vez y en orden de llegada. */
export async function despertarColaImpresion() {
  if (!cola.iniciada) return;
  if (cola.trabajando) {
    cola.otraVez = true;
    return;
  }
  cola.trabajando = true;
  try {
    await procesarPendientes(prisma, imprimirEnBrother);
  } catch (e) {
    console.error('[cola impresión] error al revisar la cola:', e?.message);
  } finally {
    cola.trabajando = false;
    if (cola.otraVez) {
      cola.otraVez = false;
      setTimeout(despertarColaImpresion, 0);
    }
  }
}
