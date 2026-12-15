'use server';

import { requerirRol } from '@/lib/auth';
import { imprimirEnBrother } from './brother';

/** Manda las etiquetas de los rollos directo a la Brother QL-800 (sin ventana de impresión). */
export async function imprimirBrotherAction(etiquetas) {
  await requerirRol('ADMIN', 'USUARIO', 'VERIFICADOR');
  try {
    const cantidad = await imprimirEnBrother(etiquetas);
    return { ok: true, cantidad };
  } catch (e) {
    return { ok: false, error: e?.message || 'No se pudo imprimir.' };
  }
}
