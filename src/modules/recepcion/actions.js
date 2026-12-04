'use server';

import { revalidatePath } from 'next/cache';
import { requerirRol } from '@/lib/auth';
import { esArchivo, validarImagen, guardarImagen, eliminarImagen } from '@/lib/uploads';
import { recepcionSchema, mensajesRecepcion } from './validation';
import { MIN_JUSTIFICACION } from '@/modules/ordenes-compra/validation';
import { guardarRecepcion } from './service';

/**
 * Guarda la verificación de la orden. Recibe FormData con:
 *  - "datos": JSON con la verificación
 *  - "foto_<ordenDetalleId>": foto opcional de cómo llegó cada tela
 */
export async function guardarRecepcionAction(ordenId, formData) {
  const sesion = await requerirRol('ADMIN', 'VERIFICADOR');

  let datos;
  try {
    datos = JSON.parse(String(formData.get('datos') ?? ''));
  } catch {
    return { ok: false, errores: ['Los datos enviados no son válidos'] };
  }
  const resultado = recepcionSchema.safeParse(datos);
  if (!resultado.success) {
    return { ok: false, errores: mensajesRecepcion(resultado.error) };
  }

  // Fotos de llegada (opcionales): se validan antes de guardar nada.
  const archivos = {};
  const errores = [];
  resultado.data.lineas.forEach((linea, i) => {
    const archivo = formData.get(`foto_${linea.ordenDetalleId}`);
    if (esArchivo(archivo)) {
      const error = validarImagen(archivo);
      if (error) errores.push(`Tela ${i + 1}: ${error}`);
      else archivos[linea.ordenDetalleId] = archivo;
    }
  });
  if (errores.length) return { ok: false, errores };

  const fotos = {};
  try {
    for (const [id, archivo] of Object.entries(archivos)) fotos[id] = await guardarImagen(archivo);
    const respuesta = await guardarRecepcion(Number(ordenId), sesion.id, resultado.data, MIN_JUSTIFICACION, fotos);
    if (!respuesta.ok) {
      await Promise.all(Object.values(fotos).map(eliminarImagen));
      return respuesta;
    }
    revalidatePath('/recepcion');
    revalidatePath('/ordenes');
    revalidatePath('/devoluciones');
    revalidatePath(`/ordenes/${ordenId}`);
    return { ok: true };
  } catch (error) {
    await Promise.all(Object.values(fotos).map(eliminarImagen));
    console.error('Error al guardar la verificación:', error);
    return { ok: false, errores: ['No se pudo guardar la verificación. Intenta de nuevo.'] };
  }
}
