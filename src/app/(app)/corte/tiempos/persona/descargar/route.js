// Descarga de los tiempos de una persona en Excel (por defecto) o en PDF (?formato=pdf).
import { requerirRol } from '@/lib/auth';
import { leerPeriodo } from '@/modules/reportes/llegadas';
import { reportePersona, excelPersona, pdfPersona, nombreArchivoPersona } from '@/modules/reportes/tiempos-corte';
import { descarga, TIPO_EXCEL, TIPO_PDF } from '@/modules/reportes/comun';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  await requerirRol('ADMIN', 'CORTE');
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const periodo = leerPeriodo(params);
  const op = String(params.op ?? '').trim().slice(0, 40);
  const datos = await reportePersona(parseInt(params.id ?? '', 10) || 0, periodo, { op });
  if (!datos) return new Response('No se encontró la persona', { status: 404 });
  if (params.formato === 'pdf') return descarga(await pdfPersona(datos), nombreArchivoPersona(datos.cortador, periodo, 'pdf', op), TIPO_PDF);
  return descarga(await excelPersona(datos), nombreArchivoPersona(datos.cortador, periodo), TIPO_EXCEL);
}
