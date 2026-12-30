import { requerirRol } from '@/lib/auth';
import { sinPrecios } from '@/lib/trabajo';
import { fichaParaImprimir } from '@/lib/ficha';
import { obtenerOrdenTrabajo } from '@/modules/ordenes-trabajo/service';
import { obtenerOrdenCorte, entradasDeHoja } from '@/modules/ordenes-corte/service';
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
  // Los tiempos de Corte no van en la ficha: solo salen en sus reportes internos.
  const [hoja, entradas] = await Promise.all([
    orden.ordenCorte ? obtenerOrdenCorte(orden.ordenCorte.id) : null,
    // Precio y fecha de entrada de las telas sacados de sus rollos (solo los ve el administrador).
    esAdmin && orden.ordenCorte ? entradasDeHoja(orden.ordenCorte.id) : null,
  ]);
  const ficha = fichaParaImprimir(esAdmin ? orden : sinPrecios(orden), hoja, null, entradas);
  if (new URL(request.url).searchParams.get('formato') === 'excel') {
    return descarga(await excelFichaTecnica(ficha, { conPrecios: esAdmin }), nombreArchivoFicha(ficha, 'xlsx'), TIPO_EXCEL);
  }
  return descarga(await pdfFichaTecnica(ficha, { conPrecios: esAdmin }), nombreArchivoFicha(ficha, 'pdf'), TIPO_PDF);
}
