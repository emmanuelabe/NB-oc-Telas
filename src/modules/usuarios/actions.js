'use server';

import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requerirAdmin, requerirSesion, crearSesion, cerrarSesion, inicioPara } from '@/lib/auth';
import { RUTA_CAMBIAR_CONTRASENA } from '@/lib/session-token';
import { erroresPorCampo } from '@/lib/validacion';
import { autenticar, crearUsuario, cambiarActivoUsuario, restablecerPassword, cambiarPassword } from './service';

const usuarioSchema = z.object({
  nombre: z.string().trim().min(2, 'El nombre es obligatorio').max(100),
  email: z.string().trim().toLowerCase().email('Correo no válido'),
  password: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres').max(100),
  rol: z.enum(['ADMIN', 'USUARIO', 'VERIFICADOR', 'CORTE'], { errorMap: () => ({ message: 'Rol no válido' }) }),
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
  // Con contraseña temporal, primero debe cambiarla.
  redirect(usuario.debeCambiarPassword ? RUTA_CAMBIAR_CONTRASENA : inicioPara(usuario.rol));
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

const passwordSchema = z.string().min(8, 'La contraseña debe tener al menos 8 caracteres').max(100);

/** El administrador asigna una contraseña temporal a otro usuario. */
export async function restablecerPasswordAction(id, _estadoPrevio, formData) {
  const sesion = await requerirAdmin();
  if (Number(id) === sesion.id) {
    return { ok: false, error: 'Para tu propia cuenta usa "Cambiar contraseña".' };
  }
  const temporal = String(formData.get('temporal') ?? '');
  const resultado = passwordSchema.safeParse(temporal);
  if (!resultado.success) return { ok: false, error: resultado.error.issues[0].message };

  const respuesta = await restablecerPassword(Number(id), resultado.data);
  if (!respuesta.ok) return respuesta;
  revalidatePath('/usuarios');
  return {
    ok: true,
    mensaje: `Listo. Entrégale a ${respuesta.usuario.nombre} esta contraseña temporal: ${resultado.data} — al entrar tendrá que cambiarla.`,
  };
}

/** Cada usuario cambia su propia contraseña. */
export async function cambiarPasswordAction(_estadoPrevio, formData) {
  const sesion = await requerirSesion();
  const actual = String(formData.get('actual') ?? '');
  const nueva = String(formData.get('nueva') ?? '');
  const confirmar = String(formData.get('confirmar') ?? '');

  const errores = {};
  if (!actual) errores.actual = 'Escribe tu contraseña actual';
  const validaNueva = passwordSchema.safeParse(nueva);
  if (!validaNueva.success) errores.nueva = validaNueva.error.issues[0].message;
  else if (nueva !== confirmar) errores.confirmar = 'Las contraseñas no coinciden';
  if (Object.keys(errores).length) return { ok: false, errores };

  const respuesta = await cambiarPassword(sesion.id, actual, nueva);
  if (!respuesta.ok) return respuesta;

  // Se renueva la sesión sin la marca de "contraseña temporal".
  await crearSesion(respuesta.usuario);
  redirect(`${inicioPara(respuesta.usuario.rol)}?clave=cambiada`);
}
