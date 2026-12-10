import { mkdir, writeFile, unlink } from 'fs/promises';
import path from 'path';
import crypto from 'crypto';

// Las fotos se guardan en disco; en la base de datos solo queda la ruta.
// UPLOAD_DIR puede ser relativa al proyecto ("uploads") o absoluta (en Railway: "/data/uploads",
// el disco permanente del servicio).
// Se limpian espacios y comillas por si la variable se escribió como `UPLOAD_DIR = "/data/uploads"`.
const carpetaConfigurada = (process.env.UPLOAD_DIR || '').trim().replace(/^["']|["']$/g, '').trim();
export const UPLOAD_DIR = path.resolve(process.cwd(), carpetaConfigurada || 'uploads');
export const URL_BASE = '/api/uploads/';

const TIPOS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
export const TIPOS_CONTENIDO = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

export function esArchivo(valor) {
  return valor && typeof valor === 'object' && typeof valor.arrayBuffer === 'function' && valor.size > 0;
}

/** Devuelve un mensaje de error o null si la imagen es válida. */
export function validarImagen(archivo) {
  if (!TIPOS[archivo.type]) return 'La foto debe ser JPG, PNG o WEBP';
  if (archivo.size > MAX_BYTES) return 'La foto no puede pesar más de 5 MB';
  return null;
}

export async function guardarImagen(archivo) {
  const nombre = `${crypto.randomUUID()}.${TIPOS[archivo.type]}`;
  try {
    await mkdir(UPLOAD_DIR, { recursive: true });
    await writeFile(path.join(UPLOAD_DIR, nombre), Buffer.from(await archivo.arrayBuffer()));
  } catch (e) {
    // Queda en los logs del servidor (en Railway: Deploy Logs) con la carpeta exacta.
    console.error(`No se pudo guardar la foto en "${UPLOAD_DIR}":`, e?.code || '', e?.message || e);
    throw new Error('No se pudo guardar la foto en el servidor.');
  }
  return URL_BASE + nombre;
}

export async function eliminarImagen(url) {
  if (!url?.startsWith(URL_BASE)) return;
  const nombre = path.basename(url);
  await unlink(path.join(UPLOAD_DIR, nombre)).catch(() => {});
}

/** Evita que se pidan archivos fuera de la carpeta de fotos. */
export function nombreArchivoSeguro(nombre) {
  return /^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(nombre) ? nombre : null;
}
