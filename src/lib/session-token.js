// Firma y verificación del token de sesión. Solo usa "jose" para que funcione
// también dentro del middleware.
import { SignJWT, jwtVerify } from 'jose';

export const SESSION_COOKIE = 'nb_session';
export const SESSION_HORAS = 8;

/** Página de inicio de cada rol. */
const INICIO_POR_ROL = { ADMIN: '/ordenes', USUARIO: '/ordenes', VERIFICADOR: '/recepcion', CORTE: '/corte/trabajo' };
export const inicioPara = (rol) => INICIO_POR_ROL[rol] ?? '/ordenes';

/** Rutas a las que puede entrar el verificador. */
export const RUTAS_VERIFICADOR = ['/recepcion', '/devoluciones', '/cambiar-contrasena', '/api/uploads', '/telas', '/inventario', '/impresiones'];

/** Rutas a las que puede entrar el administrador de corte: su área y el inventario de telas (solo consulta). */
export const RUTAS_CORTE = ['/corte', '/cambiar-contrasena', '/api/uploads', '/telas', '/inventario'];

/** Página para cambiar la contraseña (obligatoria si la contraseña es temporal). */
export const RUTA_CAMBIAR_CONTRASENA = '/cambiar-contrasena';

function clave() {
  const secreto = process.env.AUTH_SECRET;
  if (!secreto || secreto.length < 32) {
    throw new Error('AUTH_SECRET debe existir en .env y tener al menos 32 caracteres');
  }
  return new TextEncoder().encode(secreto);
}

export async function firmarToken(usuario) {
  // "cambiar": el usuario tiene una contraseña temporal y debe cambiarla antes de usar el sistema.
  return new SignJWT({ nombre: usuario.nombre, rol: usuario.rol, cambiar: Boolean(usuario.debeCambiarPassword) })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(usuario.id))
    .setIssuedAt()
    .setExpirationTime(`${SESSION_HORAS}h`)
    .sign(clave());
}

export async function verificarToken(token) {
  try {
    const { payload } = await jwtVerify(token, clave());
    return { id: Number(payload.sub), nombre: payload.nombre, rol: payload.rol, cambiar: Boolean(payload.cambiar) };
  } catch {
    return null;
  }
}
