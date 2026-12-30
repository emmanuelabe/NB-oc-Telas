// Firma y verificación del token de sesión. Solo usa "jose" para que funcione
// también dentro del middleware.
import { SignJWT, jwtVerify } from 'jose';

export const SESSION_COOKIE = 'nb_session';
// La sesión dura 12 horas desde el último uso: mientras se use, se renueva sola (ver middleware),
// así una tablet de la sala de corte no se sale a mitad de la jornada (6 a. m. a 6 p. m.).
export const SESSION_HORAS = 12;
/** Cada cuánto se renueva la sesión mientras se usa. */
export const RENOVAR_CADA_MS = 30 * 60 * 1000;
/** Máximo desde que se ingresó con la contraseña: después de esto hay que volver a ingresar. */
export const MAXIMO_DESDE_INGRESO_MS = 16 * 60 * 60 * 1000;

/** Página de inicio de cada rol. */
const INICIO_POR_ROL = { ADMIN: '/ordenes', USUARIO: '/ordenes', VERIFICADOR: '/recepcion', CORTE: '/corte/trabajo', CONFECCION: '/confeccion' };
export const inicioPara = (rol) => INICIO_POR_ROL[rol] ?? '/ordenes';

/** Rutas a las que puede entrar el verificador. */
export const RUTAS_VERIFICADOR = ['/recepcion', '/devoluciones', '/cambiar-contrasena', '/api/uploads', '/telas', '/inventario', '/impresiones'];

/** Rutas a las que puede entrar el administrador de corte: su área y el inventario de telas (solo consulta). */
export const RUTAS_CORTE = ['/corte', '/cambiar-contrasena', '/api/uploads', '/api/fichas-nuevas', '/telas', '/inventario'];

/** Rutas a las que puede entrar la supervisora de confección: solo su área. */
export const RUTAS_CONFECCION = ['/confeccion', '/cambiar-contrasena', '/api/uploads'];

/** Página para cambiar la contraseña (obligatoria si la contraseña es temporal). */
export const RUTA_CAMBIAR_CONTRASENA = '/cambiar-contrasena';

/** Ingreso de quien tenía sesión y ya no vale (desactivado o con otro rol): el middleware le borra la sesión. */
export const RUTA_FUERA = '/login?fuera=1';

function clave() {
  const secreto = process.env.AUTH_SECRET;
  if (!secreto || secreto.length < 32) {
    throw new Error('AUTH_SECRET debe existir en .env y tener al menos 32 caracteres');
  }
  return new TextEncoder().encode(secreto);
}

/** Opciones de la cookie de sesión (las usa el login y la renovación del middleware). */
export const opcionesCookie = () => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.COOKIE_SECURE === 'true',
  path: '/',
  maxAge: SESSION_HORAS * 60 * 60,
});

export async function firmarToken(usuario) {
  // "cambiar": el usuario tiene una contraseña temporal y debe cambiarla antes de usar el sistema.
  // "ini": cuándo ingresó con la contraseña (se conserva al renovar la sesión).
  return new SignJWT({ nombre: usuario.nombre, rol: usuario.rol, cambiar: Boolean(usuario.debeCambiarPassword), ini: usuario.ingreso ?? Date.now() })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(usuario.id))
    .setIssuedAt()
    .setExpirationTime(`${SESSION_HORAS}h`)
    .sign(clave());
}

export async function verificarToken(token) {
  try {
    const { payload } = await jwtVerify(token, clave());
    return { id: Number(payload.sub), nombre: payload.nombre, rol: payload.rol, cambiar: Boolean(payload.cambiar), emitido: (payload.iat ?? 0) * 1000, ingreso: Number(payload.ini) || (payload.iat ?? 0) * 1000 };
  } catch {
    return null;
  }
}
