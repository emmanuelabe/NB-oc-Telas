// Descarga del reporte de llegadas en Excel, con los mismos filtros de la página.
import { requerirRol } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { leerPeriodo, reporteLlegadas, excelLlegadas, nombreArchivo } from '@/modules/reportes/llegadas';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  await requerirRol('ADMIN', 'USUARIO');
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const periodo = leerPeriodo(params);
  const proveedorId = parseInt(params.proveedor ?? '', 10) || null;
  const proveedor = proveedorId ? await prisma.proveedor.findUnique({ where: { id: proveedorId }, select: { nombre: true } }) : null;
  const datos = await reporteLlegadas(periodo, { proveedorId: proveedor ? proveedorId : null });
  const archivo = await excelLlegadas(datos, proveedor?.nombre ?? '');
  return new Response(archivo, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${nombreArchivo(periodo)}"`,
      'Cache-Control': 'no-store',
    },
  });
}
