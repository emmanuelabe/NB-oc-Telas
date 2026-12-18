import { NextResponse } from 'next/server';
import { SESSION_COOKIE, RENOVAR_CADA_MS, MAXIMO_DESDE_INGRESO_MS, opcionesCookie, firmarToken, verificarToken, inicioPara, RUTAS_VERIFICADOR, RUTAS_CORTE, RUTA_CAMBIAR_CONTRASENA } from '@/lib/session-token';

// Protege todas las rutas: sin sesión válida se va al login.
export async function middleware(request) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const sesion = token ? await verificarToken(token) : null;
  const { pathname } = request.nextUrl;

  if (pathname.startsWith('/login')) {
    return sesion ? NextResponse.redirect(new URL(inicioPara(sesion.rol), request.url)) : NextResponse.next();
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

  // Compras (USUARIO) no entra a recepción, usuarios ni corte.
  if (
    sesion.rol === 'USUARIO' &&
    (pathname.startsWith('/recepcion') || pathname.startsWith('/usuarios') || pathname.startsWith('/corte'))
  ) {
    return NextResponse.redirect(new URL(inicioPara(sesion.rol), request.url));
  }

  const respuesta = NextResponse.next();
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
