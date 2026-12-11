import { requerirRol } from '@/lib/auth';
import { sinPrecios } from '@/lib/trabajo';
import { fichaParaImprimir } from '@/lib/ficha';
import { obtenerOrdenTrabajo, tiemposDeOrdenTrabajo } from '@/modules/ordenes-trabajo/service';
import { obtenerOrdenCorte } from '@/modules/ordenes-corte/service';
import { pdfFichaTecnica, excelFichaTecnica, nombreArchivoFicha } from '@/modules/reportes/ficha-tecnica';
import { descarga, TIPO_EXCEL, TIPO_PDF } from '@/modules/reportes/comun';

// Descarga de la ficha técnica / orden de trabajo en PDF o en Excel (?formato=excel), con lo que llenó Corte.
// Los precios de las telas solo salen para el administrador.
export async function GET(request, { params }) {
  const sesion = await requerirRol('ADMIN', 'CORTE');
  const esAdmin = sesion.rol === 'ADMIN';
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return new Response('No se encontró la orden de trabajo.', { status: 404 });
  const orden = await obtenerOrdenTrabajo(id);
  if (!orden) return new Response('No se encontró la orden de trabajo.', { status: 404 });
  const [hoja, tiempos] = await Promise.all([
    orden.ordenCorte ? obtenerOrdenCorte(orden.ordenCorte.id) : null,
    tiemposDeOrdenTrabajo(id),
  ]);
  const ficha = fichaParaImprimir(esAdmin ? orden : sinPrecios(orden), hoja, tiempos);
  if (new URL(request.url).searchParams.get('formato') === 'excel') {
    return descarga(await excelFichaTecnica(ficha, { conPrecios: esAdmin }), nombreArchivoFicha(ficha, 'xlsx'), TIPO_EXCEL);
  }
  return descarga(await pdfFichaTecnica(ficha, { conPrecios: esAdmin }), nombreArchivoFicha(ficha, 'pdf'), TIPO_PDF);
}
