'use server';

import { revalidatePath } from 'next/cache';
import { requerirRol } from '@/lib/auth';
import { recepcionSchema, mensajesRecepcion } from './validation';
import { MIN_JUSTIFICACION } from '@/modules/ordenes-compra/validation';
import { guardarRecepcion } from './service';

/** Guarda la verificación de la orden. "datos" es un objeto simple enviado por el formulario. */
export async function guardarRecepcionAction(ordenId, datos) {
  const sesion = await requerirRol('ADMIN', 'VERIFICADOR');

  const resultado = recepcionSchema.safeParse(datos);
  if (!resultado.success) {
    return { ok: false, errores: mensajesRecepcion(resultado.error) };
  }

  try {
    const respuesta = await guardarRecepcion(Number(ordenId), sesion.id, resultado.data, MIN_JUSTIFICACION);
    if (!respuesta.ok) return respuesta;
    revalidatePath('/recepcion');
    revalidatePath('/ordenes');
    revalidatePath('/devoluciones');
    revalidatePath(`/ordenes/${ordenId}`);
    return { ok: true };
  } catch (error) {
    console.error('Error al guardar la verificación:', error);
    return { ok: false, errores: ['No se pudo guardar la verificación. Intenta de nuevo.'] };
  }
}
