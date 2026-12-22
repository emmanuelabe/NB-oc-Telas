import { obtenerSesion } from '@/lib/auth';
import { versionOrdenTrabajo } from '@/modules/ordenes-trabajo/service';

export const dynamic = 'force-dynamic';

// Última vez que cambió la orden: la pantalla abierta la consulta para actualizarse sola.
export async function GET(_request, { params }) {
  const sesion = await obtenerSesion();
  if (!sesion || sesion.cambiar || !['ADMIN', 'CORTE'].includes(sesion.rol)) return Response.json({ error: 'Sin permiso' }, { status: 403 });
  const id = Number((await params).id);
  const version = Number.isInteger(id) && id > 0 ? await versionOrdenTrabajo(id) : null;
  if (!version) return Response.json({ error: 'No existe' }, { status: 404 });
  return Response.json({ version }, { headers: { 'Cache-Control': 'no-store' } });
}
