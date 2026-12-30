import { NextResponse } from 'next/server';
import { SESSION_COOKIE, RENOVAR_CADA_MS, MAXIMO_DESDE_INGRESO_MS, opcionesCookie, firmarToken, verificarToken, inicioPara, RUTAS_VERIFICADOR, RUTAS_CORTE, RUTAS_CONFECCION, RUTA_CAMBIAR_CONTRASENA } from '@/lib/session-token';

const DESARROLLO = process.env.NODE_ENV !== 'production';

/**
 * Qué puede cargar el navegador (Content-Security-Policy): solo programas, fotos y conexiones de la misma app, y
 * ninguna otra página la puede mostrar por dentro. Los programas que Next escribe en la página llevan el
 * código de esa visita (nonce); cualquier otro no corre. En desarrollo Next necesita eval.
 */
const politica = (nonce) =>
  [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}'${DESARROLLO ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self'${DESARROLLO ? ' ws: wss:' : ''}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');

/** Deja pasar la petición, con la política del navegador puesta. */
function seguir(request) {
  const csp = politica(btoa(crypto.randomUUID()));
  // Next lee el nonce de aquí y se lo pone a sus programas.
  const headers = new Headers(request.headers);
  headers.set('Content-Security-Policy', csp);
  const respuesta = NextResponse.next({ request: { headers } });
  respuesta.headers.set('Content-Security-Policy', csp);
  return respuesta;
}

// Protege todas las rutas: sin sesión válida se va al login.
export async function middleware(request) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const sesion = token ? await verificarToken(token) : null;
  const { pathname } = request.nextUrl;

  if (pathname.startsWith('/login')) {
    // La sesión dejó de valer (usuario desactivado o con otro rol; lo revisa src/lib/auth.js): se borra.
    if (request.nextUrl.searchParams.has('fuera')) {
      const respuesta = seguir(request);
      respuesta.cookies.delete(SESSION_COOKIE);
      return respuesta;
    }
    return sesion ? NextResponse.redirect(new URL(inicioPara(sesion.rol), request.url)) : seguir(request);
  }

  if (!sesion) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }
    return NextResponse.redirect(new URL('/login', request.url));
  }

  // Con contraseña temporal solo puede entrar a cambiarla.
  if (sesion.cambiar && !pathname.startsWith(RUTA_CAMBIAR_CONTRASENA)) {
    if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Debe cambiar su contraseña' }, { status: 403 });
    return NextResponse.redirect(new URL(RUTA_CAMBIAR_CONTRASENA, request.url));
  }

  // El verificador solo puede ver los pedidos por llegar y verificarlos.
  const permitidaVerificador = RUTAS_VERIFICADOR.some((ruta) => pathname.startsWith(ruta));
  if (sesion.rol === 'VERIFICADOR' && !permitidaVerificador) {
    if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Sin permiso' }, { status: 403 });
    return NextResponse.redirect(new URL(inicioPara(sesion.rol), request.url));
  }

  // El administrador de corte solo entra a su área.
  if (sesion.rol === 'CORTE' && !RUTAS_CORTE.some((ruta) => pathname.startsWith(ruta))) {
    if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Sin permiso' }, { status: 403 });
    return NextResponse.redirect(new URL(inicioPara(sesion.rol), request.url));
  }

  // La supervisora de confección solo entra a su área.
  if (sesion.rol === 'CONFECCION' && !RUTAS_CONFECCION.some((ruta) => pathname.startsWith(ruta))) {
    if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Sin permiso' }, { status: 403 });
    return NextResponse.redirect(new URL(inicioPara(sesion.rol), request.url));
  }

  // Compras (USUARIO) no entra a recepción, usuarios, corte, confección ni costos.
  if (
    sesion.rol === 'USUARIO' &&
    ['/recepcion', '/usuarios', '/corte', '/confeccion', '/costos'].some((ruta) => pathname.startsWith(ruta))
  ) {
    return NextResponse.redirect(new URL(inicioPara(sesion.rol), request.url));
  }

  const respuesta = seguir(request);
  // Sesión que se sigue usando: se renueva para que no se cierre a mitad de la jornada.
  if (Date.now() - sesion.emitido > RENOVAR_CADA_MS && Date.now() - sesion.ingreso < MAXIMO_DESDE_INGRESO_MS) {
    try {
      const nuevo = await firmarToken({ id: sesion.id, nombre: sesion.nombre, rol: sesion.rol, debeCambiarPassword: sesion.cambiar, ingreso: sesion.ingreso });
      respuesta.cookies.set(SESSION_COOKIE, nuevo, opcionesCookie());
    } catch {
      /* si no se pudo renovar, sigue con la sesión actual */
    }
  }
  return respuesta;
}

export const config = {
  // Excluye archivos de Next, el ícono y el logo (se ven también en el login sin sesión).
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.png|marca/|avisos-sw.js|manifest.webmanifest).*)'],
};
