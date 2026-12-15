// Descarga del reporte de tiempos de corte en Excel (por defecto) o en PDF (?formato=pdf), con las mismas fechas de la página.
import { requerirRol } from '@/lib/auth';
import { leerPeriodo } from '@/modules/reportes/llegadas';
import { reporteTiemposCorte, excelTiemposCorte, pdfTiemposCorte, nombreArchivo } from '@/modules/reportes/tiempos-corte';
import { descarga, TIPO_EXCEL, TIPO_PDF } from '@/modules/reportes/comun';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  await requerirRol('ADMIN', 'CORTE');
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const periodo = leerPeriodo(params);
  const datos = await reporteTiemposCorte(periodo);
  if (params.formato === 'pdf') return descarga(await pdfTiemposCorte(datos), nombreArchivo(periodo, 'pdf'), TIPO_PDF);
  return descarga(await excelTiemposCorte(datos), nombreArchivo(periodo), TIPO_EXCEL);
}
