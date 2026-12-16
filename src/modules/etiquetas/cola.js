// Cola de solicitudes de impresión de etiquetas (tabla impresiones_etiquetas).
// Desde cualquier celular o PC se crea una solicitud PENDIENTE; el servidor que corre en el
// PC OPERACIONES (el que tiene la Brother por USB) las toma en orden de llegada y las imprime
// solo: revisa cada pocos segundos y, además, apenas llega una nueva.
import { prisma } from '@/lib/prisma';
import { imprimirEnBrother } from './brother';

const CADA = 3000; // ms entre revisiones

// Un solo estado por proceso (Next puede cargar este archivo más de una vez).
const cola = (globalThis.__colaImpresionEtiquetas ??= { iniciada: false, trabajando: false, otraVez: false });

/** Arranca la cola. Solo en Windows (donde está la Brother) y si no se apagó con COLA_IMPRESION=apagada. */
export async function iniciarColaImpresion() {
  if (cola.iniciada) return;
  if (process.platform !== 'win32' || process.env.COLA_IMPRESION === 'apagada') return;
  cola.iniciada = true;
  try {
    // Las que quedaron a medias porque el servidor se apagó: no se sabe si salieron.
    await prisma.impresionEtiquetas.updateMany({
      where: { estado: 'IMPRIMIENDO' },
      data: {
        estado: 'ERROR',
        motivo: 'Se interrumpió porque el servidor se apagó o se reinició. Revisa si salieron y, si no, toca Reintentar.',
        terminadaEn: new Date(),
      },
    });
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
    for (;;) {
      const siguiente = await prisma.impresionEtiquetas.findFirst({
        where: { estado: 'PENDIENTE' },
        orderBy: { id: 'asc' },
        select: { id: true, etiquetas: true },
      });
      if (!siguiente) break;
      // La toma solo si sigue pendiente (por si otra revisión la tomó primero).
      const tomada = await prisma.impresionEtiquetas.updateMany({
        where: { id: siguiente.id, estado: 'PENDIENTE' },
        data: { estado: 'IMPRIMIENDO', intentos: { increment: 1 }, motivo: null, detalle: null, terminadaEn: null },
      });
      if (!tomada.count) continue;
      let r;
      try {
        r = await imprimirEnBrother(siguiente.etiquetas);
      } catch (e) {
        r = { ok: false, motivo: 'Las etiquetas de esta solicitud no se pueden imprimir.', detalle: e?.message };
      }
      await prisma.impresionEtiquetas.update({
        where: { id: siguiente.id },
        data: {
          estado: r.ok ? 'IMPRESA' : 'ERROR',
          motivo: r.ok ? null : String(r.motivo || '').slice(0, 500),
          detalle: r.ok || !r.detalle ? null : String(r.detalle).slice(0, 2000),
          terminadaEn: new Date(),
        },
      });
    }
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
