import { obtenerSesion } from '@/lib/auth';
import { fichasNuevas, marcarFichasVistas } from '@/modules/fichas-nuevas/service';

export const dynamic = 'force-dynamic';

// Aviso de fichas técnicas nuevas: solo para Administrador y Cortes.
async function sesionConAviso() {
  const sesion = await obtenerSesion();
  return sesion && !sesion.cambiar && (sesion.rol === 'ADMIN' || sesion.rol === 'CORTE') ? sesion : null;
}

export async function GET() {
  const sesion = await sesionConAviso();
  if (!sesion) return Response.json({ error: 'Sin permiso' }, { status: 403 });
  return Response.json({ fichas: await fichasNuevas(sesion.id) }, { headers: { 'Cache-Control': 'no-store' } });
}

// Marca como vistas las fichas indicadas: { ids: [1, 2] }.
export async function POST(request) {
  const sesion = await sesionConAviso();
  if (!sesion) return Response.json({ error: 'Sin permiso' }, { status: 403 });
  const cuerpo = await request.json().catch(() => ({}));
  const ids = Array.isArray(cuerpo?.ids) ? cuerpo.ids : [];
  await marcarFichasVistas(sesion.id, ids);
  return Response.json({ fichas: await fichasNuevas(sesion.id) });
}
