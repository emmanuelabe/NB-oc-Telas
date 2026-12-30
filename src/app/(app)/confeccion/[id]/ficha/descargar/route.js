import { requerirRol } from '@/lib/auth';
import { fichaDeConfeccion } from '@/modules/confeccion/ficha';
import { pdfFichaTecnica, nombreArchivoFicha } from '@/modules/reportes/ficha-tecnica';
import { descarga, TIPO_PDF } from '@/modules/reportes/comun';
import { idValido } from '@/lib/numeros';

// Ficha de trabajo de Confección en PDF.
export async function GET(_request, { params }) {
  await requerirRol('ADMIN', 'CONFECCION');
  const id = idValido((await params).id);
  const ficha = id ? await fichaDeConfeccion(id) : null;
  if (!ficha) return new Response('No se encontró la ficha.', { status: 404 });
  return descarga(await pdfFichaTecnica(ficha, { conPrecios: false }), nombreArchivoFicha(ficha, 'pdf'), TIPO_PDF);
}
