'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requerirAdmin, requerirRol } from '@/lib/auth';
import { erroresPorCampo } from '@/lib/validacion';
import { esArchivo, validarImagen, guardarImagen, eliminarImagen } from '@/lib/uploads';
import { cambiarFotoTela, crearTela, cambiarActivaTela, cambiarActivaTelas } from './service';
import { normalizarColor } from '@/lib/reglas';
import { refConColor } from '@/lib/formato';

/** Cambia la foto de una tela. Solo administradores. */
export async function cambiarFotoTelaAction(id, _estadoPrevio, formData) {
  await requerirAdmin();
  const archivo = formData.get('foto');
  if (!esArchivo(archivo)) return { ok: false, error: 'Selecciona una foto' };
  const error = validarImagen(archivo);
  if (error) return { ok: false, error };
  console.log(`[foto tela ${id}] recibida: ${archivo.name} (${Math.round(archivo.size / 1024)} KB)`);

  let nuevaUrl;
  try {
    nuevaUrl = await guardarImagen(archivo);
    console.log(`[foto tela ${id}] guardada en disco: ${nuevaUrl}`);
  } catch {
    return { ok: false, error: 'No se pudo guardar la foto en el servidor. Revisa la carpeta de fotos.' };
  }
  try {
    const respuesta = await cambiarFotoTela(Number(id), nuevaUrl);
    if (!respuesta.ok) {
      await eliminarImagen(nuevaUrl);
      return respuesta;
    }
    // La foto anterior ya no la usa nadie: se borra del disco.
    if (respuesta.fotoAnterior) await eliminarImagen(respuesta.fotoAnterior);
    console.log(`[foto tela ${id}] lista en la base de datos`);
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

const telaSchema = z.object({
  referencia: z
    .string()
    .trim()
    .min(1, 'La referencia es obligatoria')
    .max(60, 'La referencia es muy larga')
    .transform((s) => s.toUpperCase()),
  nombre: z.string().trim().min(2, 'El nombre es obligatorio').max(150, 'El nombre es muy largo'),
  color: z.preprocess((v) => normalizarColor(v), z.string().max(60, 'El color es muy largo').nullable()),
});

/** Agrega una tela al catálogo. Administrador y Compras. */
export async function crearTelaAction(_estadoPrevio, formData) {
  await requerirRol('ADMIN', 'USUARIO');
  const valores = {
    referencia: String(formData.get('referencia') ?? ''),
    nombre: String(formData.get('nombre') ?? ''),
    color: String(formData.get('color') ?? ''),
  };
  const resultado = telaSchema.safeParse(valores);
  if (!resultado.success) return { ok: false, errores: erroresPorCampo(resultado.error), valores };

  const archivo = formData.get('foto');
  let fotoUrl = null;
  if (esArchivo(archivo)) {
    const error = validarImagen(archivo);
    if (error) return { ok: false, errores: { foto: error }, valores };
    try {
      fotoUrl = await guardarImagen(archivo);
    } catch {
      return { ok: false, errores: { foto: 'No se pudo guardar la foto en el servidor. Revisa la carpeta de fotos.' }, valores };
    }
  }

  try {
    const respuesta = await crearTela(resultado.data, fotoUrl);
    if (!respuesta.ok) {
      if (fotoUrl) await eliminarImagen(fotoUrl);
      return { ...respuesta, valores };
    }
    revalidatePath('/telas');
    return { ok: true, mensaje: `Tela ${refConColor(respuesta.tela.referencia, respuesta.tela.color)} agregada`, valores: {} };
  } catch (e) {
    if (fotoUrl) await eliminarImagen(fotoUrl);
    console.error('Error al crear la tela:', e);
    return { ok: false, errores: { general: 'No se pudo guardar la tela. Intenta de nuevo.' }, valores };
  }
}

/** Habilita o deshabilita una tela. Administrador y Compras. */
/** Deshabilita (o vuelve a habilitar) una tela completa, con todos sus colores. Sus registros se quedan. */
export async function cambiarActivaTelasAction(ids, activa) {
  await requerirRol('ADMIN', 'USUARIO');
  const lista = (Array.isArray(ids) ? ids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0);
  if (!lista.length) return;
  await cambiarActivaTelas(lista, Boolean(activa));
  revalidatePath('/telas');
  revalidatePath('/ordenes/nueva');
}

export async function cambiarActivaTelaAction(id, activa) {
  await requerirRol('ADMIN', 'USUARIO');
  await cambiarActivaTela(Number(id), Boolean(activa));
  revalidatePath('/telas');
  revalidatePath('/ordenes/nueva');
}
