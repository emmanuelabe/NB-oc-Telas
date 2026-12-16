'use server';

import { headers } from 'next/headers';
import { requerirRol } from '@/lib/auth';
import { imprimirEnBrother, IMPRESORA_ETIQUETAS } from './brother';
import { registrarImpresion } from './historial';

/**
 * Manda las etiquetas de los rollos directo a la Brother QL-800 (sin ventana de impresión).
 * Se puede pedir desde cualquier celular o computador: imprime el servidor, que tiene la Brother.
 * Si no se pudo, devuelve el motivo para mostrárselo a quien pidió, y queda en el historial.
 */
export async function imprimirBrotherAction(etiquetas) {
  const sesion = await requerirRol('ADMIN', 'USUARIO', 'VERIFICADOR');
  const agente = (await headers()).get('user-agent') || '';
  let r;
  try {
    r = await imprimirEnBrother(etiquetas);
  } catch (e) {
    // Etiquetas no válidas o demasiadas: no llegó a la impresora, no se guarda.
    return { ok: false, error: e?.message || 'No se pudo imprimir.' };
  }
  await registrarImpresion({ usuarioId: sesion.id, agente, impresora: IMPRESORA_ETIQUETAS, etiquetas, ...r });
  return r.ok ? { ok: true, cantidad: r.cantidad } : { ok: false, error: r.motivo };
}
