'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requerirRol } from '@/lib/auth';
import { erroresPorCampo } from '@/lib/validacion';
import { cortadorSchema } from './validation';
import { crearCortador, actualizarCortador, cambiarActivoCortador } from './service';

// Quiénes pueden manejar el área de corte.
const ROLES = ['ADMIN', 'CORTE'];

const leerFormulario = (formData) => ({
  nombre: formData.get('nombre') ?? '',
  cargo: formData.get('cargo') ?? '',
  documento: formData.get('documento') ?? '',
});

export async function crearCortadorAction(_estadoPrevio, formData) {
  await requerirRol(...ROLES);
  const valores = leerFormulario(formData);
  const resultado = cortadorSchema.safeParse(valores);
  if (!resultado.success) return { ok: false, errores: erroresPorCampo(resultado.error), valores };
  const respuesta = await crearCortador(resultado.data);
  if (!respuesta.ok) return { ...respuesta, valores };
  revalidatePath('/corte/cortadores');
  return { ok: true, mensaje: `Cortador "${respuesta.cortador.nombre}" registrado.`, valores: {} };
}

export async function actualizarCortadorAction(id, _estadoPrevio, formData) {
  await requerirRol(...ROLES);
  const valores = leerFormulario(formData);
  const resultado = cortadorSchema.safeParse(valores);
  if (!resultado.success) return { ok: false, errores: erroresPorCampo(resultado.error), valores };
  const respuesta = await actualizarCortador(Number(id), resultado.data);
  if (!respuesta.ok) return { ...respuesta, valores };
  revalidatePath('/corte/cortadores');
  redirect('/corte/cortadores');
}

export async function cambiarActivoCortadorAction(formData) {
  await requerirRol(...ROLES);
  const id = Number(formData.get('id'));
  const activo = formData.get('activo') === 'true';
  if (Number.isInteger(id) && id > 0) {
    await cambiarActivoCortador(id, activo);
    revalidatePath('/corte/cortadores');
  }
}
