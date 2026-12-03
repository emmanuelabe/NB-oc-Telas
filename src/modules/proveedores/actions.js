'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requerirRol } from '@/lib/auth';
import { erroresPorCampo } from '@/lib/validacion';
import { proveedorSchema } from './validation';
import { crearProveedor, actualizarProveedor, cambiarActivoProveedor } from './service';

const ROLES = ['ADMIN', 'USUARIO'];

const leerFormulario = (formData) => ({
  nombre: formData.get('nombre') ?? '',
  telefono: formData.get('telefono') ?? '',
  correo: formData.get('correo') ?? '',
});

export async function crearProveedorAction(_estadoPrevio, formData) {
  await requerirRol(...ROLES);
  const valores = leerFormulario(formData);
  const resultado = proveedorSchema.safeParse(valores);
  if (!resultado.success) {
    return { ok: false, errores: erroresPorCampo(resultado.error), valores };
  }
  await crearProveedor(resultado.data);
  revalidatePath('/proveedores');
  return { ok: true, mensaje: `Proveedor "${resultado.data.nombre}" creado`, valores: {} };
}

export async function actualizarProveedorAction(id, _estadoPrevio, formData) {
  await requerirRol(...ROLES);
  const valores = leerFormulario(formData);
  const resultado = proveedorSchema.safeParse(valores);
  if (!resultado.success) {
    return { ok: false, errores: erroresPorCampo(resultado.error), valores };
  }
  await actualizarProveedor(Number(id), resultado.data);
  revalidatePath('/proveedores');
  redirect('/proveedores');
}

export async function cambiarActivoProveedorAction(formData) {
  await requerirRol(...ROLES);
  const id = Number(formData.get('id'));
  const activo = formData.get('activo') === 'true';
  if (Number.isInteger(id) && id > 0) {
    await cambiarActivoProveedor(id, activo);
    revalidatePath('/proveedores');
  }
}
