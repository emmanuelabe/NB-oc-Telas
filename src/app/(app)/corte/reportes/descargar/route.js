// Descarga del reporte de cortes en Excel (por defecto) o en PDF (?formato=pdf), con los mismos filtros de la página.
import { requerirRol } from '@/lib/auth';
import { leerFiltros, reporteCortes, excelCortes, pdfCortes, nombreArchivo } from '@/modules/reportes/cortes';
import { descarga, TIPO_EXCEL, TIPO_PDF } from '@/modules/reportes/comun';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  await requerirRol('ADMIN', 'CORTE');
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const filtros = leerFiltros(params);
  const datos = await reporteCortes(filtros);
  if (params.formato === 'pdf') return descarga(await pdfCortes(datos), nombreArchivo(filtros.periodo, 'pdf'), TIPO_PDF);
  return descarga(await excelCortes(datos), nombreArchivo(filtros.periodo), TIPO_EXCEL);
}
