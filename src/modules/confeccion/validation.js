import { z } from 'zod';
import { esFechaValida } from '@/lib/formato';
import { aFecha, FILAS_COSTO, MAX_PERSONAS, TEJIDOS } from '@/lib/confeccion';

const id = (mensaje) => z.coerce.number({ invalid_type_error: mensaje }).int(mensaje).positive(mensaje);
const personas = z.coerce
  .number({ invalid_type_error: 'Escribe cuántas personas' })
  .int('Las personas van en número entero')
  .min(1, 'Escribe cuántas personas hacen el proceso')
  .max(MAX_PERSONAS, `Máximo ${MAX_PERSONAS} personas`);
const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Escribe la hora');

export const inicioSchema = z.object({ procesoId: id('Escoge el proceso'), personas });

/** Sesión con las horas escritas a mano. Sin hora de fin queda en curso. */
export const sesionSchema = inicioSchema
  .extend({
    dia: z.string().refine(esFechaValida, 'Escribe la fecha'),
    desde: hora,
    hasta: z.union([z.literal(''), hora]),
    nota: z.string().trim().max(300, 'La nota es muy larga'),
  })
  .transform(({ dia, desde, hasta, nota, ...resto }) => ({
    ...resto,
    inicio: aFecha(dia, desde),
    fin: hasta ? aFecha(dia, hasta) : null,
    nota: nota || null,
  }));

const nombre = z.string().trim().min(2, 'Escribe el nombre').max(80, 'El nombre es muy largo');
export const categoriaSchema = z.object({ tejido: z.enum(Object.keys(TEJIDOS), { errorMap: () => ({ message: 'Escoge el tejido' }) }), nombre });
export const procesoSchema = z.object({ filaCosto: z.enum(Object.keys(FILAS_COSTO), { errorMap: () => ({ message: 'Escoge la fila de la hoja de costos' }) }), nombre });
