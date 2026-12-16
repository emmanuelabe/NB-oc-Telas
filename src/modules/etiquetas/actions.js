'use server';

import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { requerirRol } from '@/lib/auth';
import { validarEtiquetas, IMPRESORA_ETIQUETAS } from './brother';
import { crearSolicitud, estadoSolicitud, reintentarSolicitud } from './historial';
import { despertarColaImpresion } from './cola';

const ROLES = ['ADMIN', 'USUARIO', 'VERIFICADOR'];

/**
 * Solicitud de impresión de etiquetas de rollos en la Brother QL-800. Se puede pedir desde
 * cualquier celular o computador: queda guardada y el PC que tiene la Brother la imprime solo.
 */
export async function solicitarImpresionAction(etiquetas) {
  const sesion = await requerirRol(...ROLES);
  let lista;
  try {
    lista = validarEtiquetas(etiquetas);
  } catch (e) {
    return { ok: false, error: e?.message || 'No se pudo pedir la impresión.' };
  }
  const agente = (await headers()).get('user-agent') || '';
  const id = await crearSolicitud({ usuarioId: sesion.id, agente, impresora: IMPRESORA_ETIQUETAS, etiquetas: lista });
  despertarColaImpresion();
  revalidatePath('/impresiones');
  return { ok: true, id };
}

/** En qué va una solicitud (para mostrarlo en vivo a quien la pidió). */
export async function estadoImpresionAction(id) {
  await requerirRol(...ROLES);
  const s = await estadoSolicitud(Number(id));
  return s ? { ok: true, ...s } : { ok: false, error: 'No se encontró la solicitud.' };
}

/** Vuelve a mandar a la cola una solicitud que falló (por ejemplo, después de poner papel). */
export async function reintentarImpresionAction(id) {
  await requerirRol(...ROLES);
  const ok = await reintentarSolicitud(Number(id));
  if (ok) despertarColaImpresion();
  revalidatePath('/impresiones');
  return ok ? { ok: true } : { ok: false, error: 'Esa solicitud ya no tiene error.' };
}
