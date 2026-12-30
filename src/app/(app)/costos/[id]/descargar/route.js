import { requerirAdmin } from '@/lib/auth';
import { obtenerHojaCosto } from '@/modules/costos/service';
import { excelHojaCosto, nombreArchivoCosto } from '@/modules/reportes/hoja-costos';
import { descarga, TIPO_EXCEL } from '@/modules/reportes/comun';
import { idValido } from '@/lib/numeros';

// Hoja de costos guardada, en Excel y con el formato de la empresa.
export async function GET(_request, { params }) {
  await requerirAdmin();
  const id = idValido((await params).id);
  const h = id ? await obtenerHojaCosto(id) : null;
  if (!h?.guardada) return new Response('Primero guarda la hoja de costos.', { status: 404 });
  return descarga(await excelHojaCosto(h.guardada), nombreArchivoCosto(h.guardada), TIPO_EXCEL);
}
