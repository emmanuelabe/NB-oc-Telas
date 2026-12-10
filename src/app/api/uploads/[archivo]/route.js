import { readFile } from 'fs/promises';
import path from 'path';
import { UPLOAD_DIR, TIPOS_CONTENIDO, nombreArchivoSeguro } from '@/lib/uploads';

// Sirve las fotos de telas guardadas en la carpeta "uploads".
// El middleware ya exige sesión iniciada para llegar aquí.
export async function GET(_request, { params }) {
  const { archivo } = await params;
  const nombre = nombreArchivoSeguro(archivo);
  if (!nombre) return new Response('No encontrado', { status: 404 });

  try {
    const contenido = await readFile(path.join(UPLOAD_DIR, nombre));
    const extension = nombre.split('.').pop();
    return new Response(contenido, {
      headers: {
        'Content-Type': TIPOS_CONTENIDO[extension],
        'Cache-Control': 'private, max-age=31536000, immutable',
      },
    });
  } catch (e) {
    console.error(`[fotos] no se pudo leer ${path.join(UPLOAD_DIR, nombre)}:`, e?.code || e?.message || e);
    return new Response('No encontrado', { status: 404 });
  }
}
