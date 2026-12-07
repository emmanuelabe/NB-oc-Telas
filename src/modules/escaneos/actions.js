'use server';

import { revalidatePath } from 'next/cache';
import { requerirRol } from '@/lib/auth';
import { registrarEscaneo, quitarEscaneo, ultimosEscaneos } from './service';

const aId = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

/** Guarda un escaneo y devuelve los últimos escaneos. */
export async function registrarEscaneoAction(codigo) {
  const sesion = await requerirRol('ADMIN', 'USUARIO', 'VERIFICADOR');
  try {
    const respuesta = await registrarEscaneo(sesion.id, codigo);
    if (respuesta.ok) revalidatePath('/telas');
    return { ...respuesta, recientes: await ultimosEscaneos() };
  } catch (error) {
    console.error('Error al registrar el escaneo:', error);
    return { ok: false, error: 'No se pudo guardar el escaneo. Intenta de nuevo.' };
  }
}

/** Quita un escaneo hecho por error. */
export async function quitarEscaneoAction(escaneoId) {
  await requerirRol('ADMIN', 'USUARIO', 'VERIFICADOR');
  const id = aId(escaneoId);
  if (!id) return { ok: false, error: 'Datos no válidos' };
  const respuesta = await quitarEscaneo(id);
  if (respuesta.ok) revalidatePath('/telas');
  return { ...respuesta, recientes: await ultimosEscaneos() };
}
