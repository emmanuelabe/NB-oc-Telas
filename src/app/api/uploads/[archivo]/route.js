import { obtenerSesion } from '@/lib/auth';
import { TIPOS_CONTENIDO, nombreArchivoSeguro, leerImagen } from '@/lib/uploads';

// Sirve las fotos (de la base de datos; las viejas, del disco de este computador).
// Además del middleware, se revisa que el usuario siga activo.
export async function GET(_request, { params }) {
  if (!(await obtenerSesion())) return new Response('No autorizado', { status: 401 });
  const { archivo } = await params;
  const nombre = nombreArchivoSeguro(archivo);
  if (!nombre) return new Response('No encontrado', { status: 404 });

  const contenido = await leerImagen(nombre).catch((e) => {
    console.error(`[fotos] no se pudo leer ${nombre}:`, e?.code || e?.message || e);
    return null;
  });
  if (!contenido) return new Response('No encontrado', { status: 404 });
  return new Response(contenido, {
    headers: {
      'Content-Type': TIPOS_CONTENIDO[nombre.split('.').pop()],
      'Cache-Control': 'private, max-age=31536000, immutable',
    },
  });
}
