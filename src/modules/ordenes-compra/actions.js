'use server';

import { revalidatePath } from 'next/cache';
import { requerirSesion } from '@/lib/auth';
import { esArchivo, validarImagen } from '@/lib/uploads';
import { ordenSchema, mensajesOrden, ESTADOS } from './validation';
import { crearOrden, cambiarEstadoOrden } from './service';

/**
 * Recibe FormData con:
 *  - "datos": JSON con proveedorId, fecha, observaciones, lineas[]
 *  - "foto_<i>": foto opcional de la tela de la línea i
 */
export async function crearOrdenAction(formData) {
  await requerirSesion();

  let datos;
  try {
    datos = JSON.parse(String(formData.get('datos') ?? ''));
  } catch {
    return { ok: false, errores: ['Los datos enviados no son válidos'] };
  }

  const resultado = ordenSchema.safeParse(datos);
  if (!resultado.success) {
    return { ok: false, errores: mensajesOrden(resultado.error) };
  }

  const fotos = {};
  const errores = [];
  resultado.data.lineas.forEach((_, i) => {
    const archivo = formData.get(`foto_${i}`);
    if (esArchivo(archivo)) {
      const error = validarImagen(archivo);
      if (error) errores.push(`Tela ${i + 1}: ${error}`);
      else fotos[i] = archivo;
    }
  });
  if (errores.length) return { ok: false, errores };

  try {
    const respuesta = await crearOrden(resultado.data, fotos);
    if (!respuesta.ok) return respuesta;
    revalidatePath('/ordenes');
    revalidatePath('/telas');
    return { ok: true, id: respuesta.id };
  } catch (error) {
    console.error('Error al crear la orden de compra:', error);
    return { ok: false, errores: ['No se pudo guardar la orden. Intenta de nuevo.'] };
  }
}

export async function cambiarEstadoAction(id, formData) {
  await requerirSesion();
  const estado = String(formData.get('estado'));
  if (!ESTADOS.includes(estado)) return;
  await cambiarEstadoOrden(Number(id), estado);
  revalidatePath('/ordenes');
  revalidatePath(`/ordenes/${id}`);
}
