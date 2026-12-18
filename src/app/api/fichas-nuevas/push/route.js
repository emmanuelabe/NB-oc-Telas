import { obtenerSesion } from '@/lib/auth';
import { clavesPush, guardarSuscripcion, borrarSuscripcion } from '@/modules/fichas-nuevas/push';

export const dynamic = 'force-dynamic';

// Notificaciones push de fichas nuevas: solo Administrador y Cortes.
async function sesionConAviso() {
  const sesion = await obtenerSesion();
  return sesion && !sesion.cambiar && (sesion.rol === 'ADMIN' || sesion.rol === 'CORTE') ? sesion : null;
}

// Llave pública con que el equipo se suscribe.
export async function GET() {
  if (!(await sesionConAviso())) return Response.json({ error: 'Sin permiso' }, { status: 403 });
  return Response.json({ clavePublica: (await clavesPush()).publicKey });
}

// Guarda la suscripción de este equipo: { suscripcion }.
export async function POST(request) {
  const sesion = await sesionConAviso();
  if (!sesion) return Response.json({ error: 'Sin permiso' }, { status: 403 });
  const cuerpo = await request.json().catch(() => ({}));
  try {
    await guardarSuscripcion(sesion.id, cuerpo?.suscripcion, request.headers.get('user-agent'));
  } catch {
    return Response.json({ error: 'Suscripción no válida' }, { status: 400 });
  }
  return Response.json({ ok: true });
}

// Quita la suscripción de este equipo: { endpoint }.
export async function DELETE(request) {
  if (!(await sesionConAviso())) return Response.json({ error: 'Sin permiso' }, { status: 403 });
  const cuerpo = await request.json().catch(() => ({}));
  await borrarSuscripcion(cuerpo?.endpoint);
  return Response.json({ ok: true });
}
