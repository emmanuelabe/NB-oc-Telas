import { readFile, unlink } from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { prisma } from '@/lib/prisma';

// Las fotos se guardan EN LA BASE DE DATOS (tabla imagenes), así se ven en cualquier computador
// que use la misma base. La URL es /api/uploads/<nombre>.
// Antes se guardaban en disco (carpeta UPLOAD_DIR): esas fotos viejas se siguen leyendo de ahí y se
// pasan a la base solas la primera vez que se ven (o con `npm run fotos:subir`).
// UPLOAD_DIR puede ser relativa al proyecto ("uploads") o absoluta (en Railway: "/data/uploads").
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
    await prisma.imagen.create({ data: { nombre, tipo: archivo.type, datos: Buffer.from(await archivo.arrayBuffer()) } });
  } catch (e) {
    console.error(`No se pudo guardar la foto ${nombre} en la base de datos:`, e?.code || '', e?.message || e);
    throw new Error('No se pudo guardar la foto en el servidor.');
  }
  return URL_BASE + nombre;
}

export async function eliminarImagen(url) {
  if (!url?.startsWith(URL_BASE)) return;
  const nombre = path.basename(url);
  await prisma.imagen.deleteMany({ where: { nombre } }).catch(() => {});
  await unlink(path.join(UPLOAD_DIR, nombre)).catch(() => {});
}

/**
 * Lee una foto por su nombre: primero de la base; si no está, del disco de este computador
 * (fotos viejas) y, si la encuentra ahí, la sube a la base para que los demás también la vean.
 * Devuelve el Buffer o null.
 */
export async function leerImagen(nombre) {
  if (!nombreArchivoSeguro(nombre)) return null;
  const enBase = await prisma.imagen.findUnique({ where: { nombre }, select: { datos: true } });
  if (enBase) return Buffer.from(enBase.datos);
  try {
    const contenido = await readFile(path.join(UPLOAD_DIR, nombre));
    const tipo = TIPOS_CONTENIDO[nombre.split('.').pop()];
    await prisma.imagen
      .create({ data: { nombre, tipo, datos: contenido } })
      .catch(() => {}); // si otro la subió al mismo tiempo, no pasa nada
    return contenido;
  } catch {
    return null;
  }
}

/** Evita que se pidan archivos fuera de la carpeta de fotos. */
export function nombreArchivoSeguro(nombre) {
  return /^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(nombre) ? nombre : null;
}
