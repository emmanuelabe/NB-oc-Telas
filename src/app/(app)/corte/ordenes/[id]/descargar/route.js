// Descarga del reporte de una orden de corte en PDF (?formato=pdf) o en Excel (?formato=excel).
import { requerirRol } from '@/lib/auth';
import { obtenerOrdenCorte } from '@/modules/ordenes-corte/service';
import { salidasDeOrden } from '@/modules/salidas-rollo/service';
import { excelOrdenCorte, pdfOrdenCorte, nombreArchivoOrden } from '@/modules/reportes/orden-corte';
import { descarga, TIPO_EXCEL, TIPO_PDF } from '@/modules/reportes/comun';

export const dynamic = 'force-dynamic';

export async function GET(request, { params }) {
  await requerirRol('ADMIN', 'CORTE');
  const id = Number((await params).id);
  const [o, salidas] = Number.isInteger(id) && id > 0 ? await Promise.all([obtenerOrdenCorte(id), salidasDeOrden(id)]) : [null, []];
  if (!o) return new Response('No se encontró la orden de corte.', { status: 404 });
  if (new URL(request.url).searchParams.get('formato') === 'excel') {
    return descarga(await excelOrdenCorte(o, salidas), nombreArchivoOrden(o, 'xlsx'), TIPO_EXCEL);
  }
  return descarga(await pdfOrdenCorte(o, salidas), nombreArchivoOrden(o, 'pdf'), TIPO_PDF);
}
