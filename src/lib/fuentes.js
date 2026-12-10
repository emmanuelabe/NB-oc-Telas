import { Fraunces, IBM_Plex_Mono, Jost } from 'next/font/google';

/**
 * Fuentes de la aplicación (las mismas en el inicio de sesión y adentro):
 * - Jost para el texto (--fuente-texto)
 * - Fraunces en cursiva para los títulos grandes (--fuente-titulo)
 * - IBM Plex Mono para códigos como números de OC o de rollo (--fuente-mono)
 * Next las descarga al compilar y las sirve desde la misma página (no dependen de Google al usarla).
 */
const texto = Jost({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--fuente-texto', display: 'swap' });
const titulo = Fraunces({ subsets: ['latin'], style: ['italic'], weight: ['400'], variable: '--fuente-titulo', display: 'swap' });
const mono = IBM_Plex_Mono({ subsets: ['latin'], weight: ['400', '500'], variable: '--fuente-mono', display: 'swap' });

/** Clases que activan las tres variables de fuente en el elemento donde se pongan. */
export const clasesFuentes = `${texto.variable} ${titulo.variable} ${mono.variable}`;
