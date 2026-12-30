import { requerirRol } from '@/lib/auth';
import { obtenerConfeccion } from '@/modules/confeccion/service';
import { nombreArchivoConfeccion, pdfConfeccion, reporteConfeccion } from '@/modules/reportes/confeccion';
import { descarga, TIPO_PDF } from '@/modules/reportes/comun';
import { idValido } from '@/lib/numeros';

// Reporte de Confección de una referencia en PDF.
export async function GET(_request, { params }) {
  await requerirRol('ADMIN', 'CONFECCION');
  const id = idValido((await params).id);
  const o = id ? await obtenerConfeccion(id) : null;
  if (!o?.confeccion) return new Response('No se encontró el reporte.', { status: 404 });
  const d = reporteConfeccion(o);
  return descarga(await pdfConfeccion(d), nombreArchivoConfeccion(d), TIPO_PDF);
}
