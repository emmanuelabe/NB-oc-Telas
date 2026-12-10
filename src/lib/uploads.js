import { mkdir, writeFile, unlink } from 'fs/promises';
import path from 'path';
import crypto from 'crypto';

// Las fotos se guardan en disco; en la base de datos solo queda la ruta.
// UPLOAD_DIR puede ser relativa al proyecto ("uploads") o absoluta (en Railway: "/data/uploads",
// el disco permanente del servicio).
export const UPLOAD_DIR = path.resolve(process.cwd(), process.env.UPLOAD_DIR || 'uploads');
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
  await mkdir(UPLOAD_DIR, { recursive: true });
  await writeFile(path.join(UPLOAD_DIR, nombre), Buffer.from(await archivo.arrayBuffer()));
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
