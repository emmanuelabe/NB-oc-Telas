import { z } from 'zod';
import { leerNumero } from './numeros';

/** Convierte "" o espacios en null. */
export const textoOpcional = (schema) =>
  z.preprocess((v) => {
    if (v === undefined || v === null) return null;
    const t = String(v).trim();
    return t === '' ? null : t;
  }, schema.nullable());

/** Número obligatorio desde un input de texto. */
export const numeroRequerido = (mensaje) =>
  z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : leerNumero(v)),
    z.number({ required_error: mensaje, invalid_type_error: mensaje }),
  );

/** Convierte errores de zod a { campo: 'mensaje' }. */
export function erroresPorCampo(error) {
  const salida = {};
  for (const issue of error.issues) {
    const campo = issue.path.join('.') || 'general';
    if (!salida[campo]) salida[campo] = issue.message;
  }
  return salida;
}
