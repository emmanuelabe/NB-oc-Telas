// Descarga del reporte de llegadas en Excel (por defecto) o en PDF (?formato=pdf), con los mismos filtros de la página.
import { requerirRol } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { leerPeriodo, reporteLlegadas, excelLlegadas, pdfLlegadas, nombreArchivo } from '@/modules/reportes/llegadas';
import { descarga, TIPO_EXCEL, TIPO_PDF } from '@/modules/reportes/comun';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  await requerirRol('ADMIN', 'USUARIO');
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const periodo = leerPeriodo(params);
  const proveedorId = parseInt(params.proveedor ?? '', 10) || null;
  const proveedor = proveedorId ? await prisma.proveedor.findUnique({ where: { id: proveedorId }, select: { nombre: true } }) : null;
  const datos = await reporteLlegadas(periodo, { proveedorId: proveedor ? proveedorId : null });
  if (params.formato === 'pdf') {
    return descarga(await pdfLlegadas(datos, proveedor?.nombre ?? ''), nombreArchivo(periodo, 'pdf'), TIPO_PDF);
  }
  return descarga(await excelLlegadas(datos, proveedor?.nombre ?? ''), nombreArchivo(periodo), TIPO_EXCEL);
}
