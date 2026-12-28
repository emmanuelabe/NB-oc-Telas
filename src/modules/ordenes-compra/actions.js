'use server';

import { revalidatePath } from 'next/cache';
import { requerirRol } from '@/lib/auth';
import { esArchivo, validarImagen } from '@/lib/uploads';
import { ordenSchema, edicionSchema, mensajesOrden, cambioEstadoSchema, MIN_JUSTIFICACION } from './validation';
import { crearOrden, editarOrden, cambiarEstadoOrden } from './service';

const ROLES = ['ADMIN', 'USUARIO'];

/**
 * Recibe FormData con:
 *  - "datos": JSON con proveedorId, fecha, observaciones, lineas[]
 *  - "foto_<i>": foto opcional de la tela de la línea i
 */
export async function crearOrdenAction(formData) {
  await requerirRol(...ROLES);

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

/** Corregir una orden pendiente (fecha de llegada, observaciones, metros y precio): solo el administrador. */
export async function editarOrdenAction(id, datos) {
  const sesion = await requerirRol('ADMIN');
  const resultado = edicionSchema.safeParse(datos);
  if (!resultado.success) return { ok: false, errores: mensajesOrden(resultado.error) };

  try {
    const respuesta = await editarOrden(Number(id), resultado.data, sesion.id);
    if (!respuesta.ok) return respuesta;
  } catch (error) {
    console.error('Error al editar la orden de compra:', error);
    return { ok: false, errores: ['No se pudieron guardar los cambios. Intenta de nuevo.'] };
  }
  revalidatePath('/ordenes', 'layout');
  revalidatePath('/pedidos', 'layout');
  revalidatePath('/recepcion', 'layout');
  revalidatePath('/telas', 'layout');
  return { ok: true };
}

export async function cambiarEstadoAction(id, _estadoPrevio, formData) {
  const sesion = await requerirRol(...ROLES);
  const valores = {
    estado: String(formData.get('estado') ?? ''),
    justificacion: String(formData.get('justificacion') ?? ''),
    telas: {},
  };
  // Al pasar a Recibida: "tela_<ordenDetalleId>" = qué pasó y "motivo_<ordenDetalleId>" = por qué se devolvió.
  for (const [campo, valor] of formData.entries()) {
    const linea = campo.match(/^tela_(\d+)$/)?.[1];
    if (linea) valores.telas[linea] = { decision: String(valor), motivo: String(formData.get(`motivo_${linea}`) ?? '') || null };
  }
  const resultado = cambioEstadoSchema.safeParse(valores);
  if (!resultado.success) {
    return { ok: false, error: resultado.error.issues[0].message, valores };
  }

  try {
    const respuesta = await cambiarEstadoOrden({
      id: Number(id),
      estado: resultado.data.estado,
      justificacion: resultado.data.justificacion,
      telas: resultado.data.telas,
      usuarioId: sesion.id,
      minimoJustificacion: MIN_JUSTIFICACION,
    });
    if (!respuesta.ok) return { ...respuesta, valores };
  } catch (error) {
    console.error('Error al cambiar el estado:', error);
    return { ok: false, error: 'No se pudo cambiar el estado. Intenta de nuevo.', valores };
  }

  revalidatePath('/ordenes');
  revalidatePath(`/ordenes/${id}`);
  revalidatePath('/pedidos', 'layout');
  revalidatePath('/recepcion');
  revalidatePath('/devoluciones');
  revalidatePath('/telas', 'layout');
  return { ok: true, mensaje: 'Estado actualizado', valores: {} };
}
