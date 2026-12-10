/**
 * Fuentes de la aplicación (las mismas en el inicio de sesión y adentro):
 * - Jost para el texto (--fuente-texto)
 * - Fraunces en cursiva para los títulos grandes (--fuente-titulo)
 * - IBM Plex Mono para códigos como números de OC o de rollo (--fuente-mono)
 *
 * Antes se descargaban de Google con next/font/google al compilar, pero en el PC de la empresa
 * esa descarga falla y `npm run build` se cae (producción no compila). Ahora las variables se
 * definen en globals.css (clase .fuentes-app): usan esas fuentes si el equipo las tiene y, si no,
 * fuentes parecidas del sistema. La página nunca depende de internet para compilar.
 */
export const clasesFuentes = 'fuentes-app';
