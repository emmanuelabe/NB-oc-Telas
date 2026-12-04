'use server';

import { revalidatePath } from 'next/cache';
import { requerirAdmin } from '@/lib/auth';
import { esArchivo, validarImagen, guardarImagen, eliminarImagen } from '@/lib/uploads';
import { cambiarFotoTela } from './service';

/** Cambia la foto de una tela. Solo administradores. */
export async function cambiarFotoTelaAction(id, _estadoPrevio, formData) {
  await requerirAdmin();
  const archivo = formData.get('foto');
  if (!esArchivo(archivo)) return { ok: false, error: 'Selecciona una foto' };
  const error = validarImagen(archivo);
  if (error) return { ok: false, error };

  const nuevaUrl = await guardarImagen(archivo);
  try {
    const respuesta = await cambiarFotoTela(Number(id), nuevaUrl);
    if (!respuesta.ok) {
      await eliminarImagen(nuevaUrl);
      return respuesta;
    }
    // La foto anterior ya no la usa nadie: se borra del disco.
    if (respuesta.fotoAnterior) await eliminarImagen(respuesta.fotoAnterior);
  } catch (e) {
    await eliminarImagen(nuevaUrl);
    console.error('Error al cambiar la foto de la tela:', e);
    return { ok: false, error: 'No se pudo cambiar la foto. Intenta de nuevo.' };
  }

  revalidatePath('/telas');
  revalidatePath('/ordenes', 'layout');
  revalidatePath('/pedidos');
  return { ok: true, mensaje: 'Foto actualizada' };
}
