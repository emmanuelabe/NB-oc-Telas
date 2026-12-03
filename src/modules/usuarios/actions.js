'use server';

import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requerirAdmin, crearSesion, cerrarSesion, inicioPara } from '@/lib/auth';
import { erroresPorCampo } from '@/lib/validacion';
import { autenticar, crearUsuario, cambiarActivoUsuario } from './service';

const usuarioSchema = z.object({
  nombre: z.string().trim().min(2, 'El nombre es obligatorio').max(100),
  email: z.string().trim().toLowerCase().email('Correo no válido'),
  password: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres').max(100),
  rol: z.enum(['ADMIN', 'USUARIO', 'VERIFICADOR'], { errorMap: () => ({ message: 'Rol no válido' }) }),
});

export async function loginAction(_estadoPrevio, formData) {
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  const password = String(formData.get('password') ?? '');
  if (!email || !password) {
    return { error: 'Escribe tu correo y contraseña', email };
  }
  const usuario = await autenticar(email, password);
  if (!usuario) {
    return { error: 'Correo o contraseña incorrectos', email };
  }
  await crearSesion(usuario);
  redirect(inicioPara(usuario.rol));
}

export async function logoutAction() {
  await cerrarSesion();
  redirect('/login');
}

export async function crearUsuarioAction(_estadoPrevio, formData) {
  await requerirAdmin();
  const valores = {
    nombre: String(formData.get('nombre') ?? ''),
    email: String(formData.get('email') ?? ''),
    password: String(formData.get('password') ?? ''),
    rol: String(formData.get('rol') ?? 'USUARIO'),
  };
  const resultado = usuarioSchema.safeParse(valores);
  if (!resultado.success) {
    return { ok: false, errores: erroresPorCampo(resultado.error), valores: { ...valores, password: '' } };
  }
  const respuesta = await crearUsuario(resultado.data);
  if (!respuesta.ok) return { ...respuesta, valores: { ...valores, password: '' } };
  revalidatePath('/usuarios');
  return { ok: true, mensaje: `Usuario ${resultado.data.email} creado`, valores: {} };
}

export async function cambiarActivoUsuarioAction(formData) {
  const sesion = await requerirAdmin();
  const id = Number(formData.get('id'));
  const activo = formData.get('activo') === 'true';
  if (!Number.isInteger(id) || id <= 0 || id === sesion.id) return; // no puedes desactivarte a ti mismo
  await cambiarActivoUsuario(id, activo);
  revalidatePath('/usuarios');
}
