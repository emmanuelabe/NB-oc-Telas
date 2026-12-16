// Lo que comparten los reportes en Excel y en PDF: datos de la empresa, colores, logo y formatos.
import { readFile } from 'node:fs/promises';
import path from 'node:path';

/** Datos de la empresa que van arriba de cada reporte. */
export const EMPRESA = { nombre: 'DUMESA S.A.', nit: 'NIT 800.178.040', marca: 'Confección de ropa para niñas · Marca Nauty Blue' };

// Colores en el formato de Excel (ARGB).
export const ROSA = 'FFEC008B';
export const GRIS = 'FF6B6B6B';
export const ROJO = 'FFB3261E';
export const VERDE = 'FF1E7B34';
export const AMBAR = 'FF8A5A00';

// Formatos de las columnas con números (se usan igual en Excel y en PDF).
export const MONEDA = '"$"#,##0';
export const METROS = '#,##0.00';
export const ENTERO = '0';
export const NUMERO = 'General'; // número tal cual (ej. capas: 12; retazo: 1,5)
export const FECHA = 'dd/mm/yyyy';
// Tiempos: el dato va en horas (HORAS) o en minutos (MINUTOS) y se muestra como "1 h 30 min" o
// "6 min 30 s", nunca en decimal. En Excel queda como tiempo de verdad (se puede sumar).
export const HORAS = '[h] "h" mm "min"';
export const MINUTOS = '[m] "min" ss "s"';
/** Valor que va en la celda de Excel: los tiempos pasan a fracción de día (así los lee Excel). */
export const valorExcel = (v, formato) =>
  typeof v !== 'number' ? v : formato === HORAS ? v / 24 : formato === MINUTOS ? v / 1440 : v;
/** Un tiempo como texto: horas -> "1 h 30 min"; minutos -> "6 min 30 s". */
export function textoTiempo(v, formato) {
  if (formato === HORAS) {
    const min = Math.round(v * 60);
    const h = Math.floor(min / 60);
    if (!min) return '—';
    if (!h) return `${min} min`;
    return min % 60 ? `${h} h ${min % 60} min` : `${h} h`;
  }
  const s = Math.round(v * 60);
  const m = Math.floor(s / 60);
  if (!s) return '—';
  if (!m) return `${s} s`;
  return s % 60 ? `${m} min ${s % 60} s` : `${m} min`;
}

/** ¿La columna va alineada a la derecha? (las de números, o las marcadas con derecha; las fechas no). */
export const aLaDerecha = (columna) => Boolean(columna.derecha) || (Boolean(columna.formato) && columna.formato !== FECHA);

/** Logo de Nauty Blue (Buffer), o null si no está: el reporte sale igual sin él. */
export async function leerLogo() {
  try {
    return await readFile(path.join(process.cwd(), 'public', 'marca', 'logo.png'));
  } catch {
    return null;
  }
}

/**
 * Celda con varias líneas: la primera en negrita y las demás en gris (las vacías no salen).
 * Así caben varios datos en una columna angosta y la hoja se imprime vertical en carta sin achicarse.
 * Usa el formato de texto enriquecido de Excel; el PDF lo convierte a su manera.
 */
export function lineas(principal, ...otras) {
  const resto = otras.filter(Boolean);
  return {
    richText: [
      { text: String(principal ?? ''), font: { bold: true, size: 10 } },
      ...resto.map((t) => ({ text: `\n${t}`, font: { size: 9, color: { argb: GRIS } } })),
    ],
  };
}

/** Texto apto para el nombre de un archivo descargado (sin tildes, espacios ni símbolos). */
export const paraArchivo = (texto) =>
  String(texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'reporte';

/** Tipos de archivo de las descargas. */
export const TIPO_EXCEL = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const TIPO_PDF = 'application/pdf';

/** Respuesta de descarga de un archivo. */
export const descarga = (archivo, nombre, tipo) =>
  new Response(archivo, {
    headers: {
      'Content-Type': tipo,
      'Content-Disposition': `attachment; filename="${nombre}"`,
      'Cache-Control': 'no-store',
    },
  });
