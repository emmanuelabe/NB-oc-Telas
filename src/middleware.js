import { NextResponse } from 'next/server';
import { SESSION_COOKIE, verificarToken } from '@/lib/session-token';

// Protege todas las rutas: sin sesión válida se va al login.
export async function middleware(request) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const sesion = token ? await verificarToken(token) : null;
  const { pathname } = request.nextUrl;

  if (pathname.startsWith('/login')) {
    return sesion ? NextResponse.redirect(new URL('/ordenes', request.url)) : NextResponse.next();
  }

  if (!sesion) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
    }
    return NextResponse.redirect(new URL('/login', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
