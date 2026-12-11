import { TIPOS_CONTENIDO, nombreArchivoSeguro, leerImagen } from '@/lib/uploads';

// Sirve las fotos (de la base de datos; las viejas, del disco de este computador).
// El middleware ya exige sesión iniciada para llegar aquí.
export async function GET(_request, { params }) {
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
