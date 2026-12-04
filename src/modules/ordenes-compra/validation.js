import { z } from 'zod';
import { numeroRequerido } from '@/lib/validacion';
import { esFechaValida, ESTADOS_DESTINO_MANUAL } from '@/lib/formato';

export const MIN_JUSTIFICACION = 10;

export const cambioEstadoSchema = z.object({
  estado: z.enum(ESTADOS_DESTINO_MANUAL, { errorMap: () => ({ message: 'Selecciona un estado válido' }) }),
  justificacion: z.string().trim().max(1000, 'La justificación es muy larga').optional().default(''),
});

const lineaSchema = z.object({
  referencia: z
    .string({ required_error: 'La referencia es obligatoria' })
    .trim()
    .min(1, 'La referencia es obligatoria')
    .max(60, 'La referencia es muy larga')
    .transform((s) => s.toUpperCase()),
  nombre: z.string().trim().max(150, 'El nombre es muy largo').optional().default(''),
  metraje: numeroRequerido('Escribe el metraje').pipe(
    z.number().positive('El metraje debe ser mayor que 0').max(10_000_000),
  ),
  precioUnitario: numeroRequerido('Escribe el precio').pipe(
    z.number().nonnegative('El precio no puede ser negativo').max(1_000_000_000),
  ),
});

export const ordenSchema = z
  .object({
    proveedorId: numeroRequerido('Selecciona un proveedor').pipe(
      z.number().int().positive('Selecciona un proveedor'),
    ),
    fecha: z.string().refine(esFechaValida, 'La fecha de la orden no es válida'),
    // Opcional: vacío = sin fecha programada.
    fechaProgramada: z.preprocess(
      (v) => (typeof v === 'string' && v.trim() ? v.trim() : null),
      z.string().refine(esFechaValida, 'La fecha programada no es válida').nullable(),
    ),
    observaciones: z.string().trim().max(1000).optional().default(''),
    lineas: z.array(lineaSchema).min(1, 'Agrega al menos una tela'),
  })
  .superRefine((datos, ctx) => {
    if (datos.fechaProgramada && datos.fechaProgramada < datos.fecha) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['fechaProgramada'],
        message: 'La fecha programada no puede ser anterior a la fecha de la orden',
      });
    }
    const vistas = new Set();
    datos.lineas.forEach((linea, i) => {
      if (vistas.has(linea.referencia)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['lineas', i, 'referencia'],
          message: `La referencia ${linea.referencia} está repetida en la orden`,
        });
      }
      vistas.add(linea.referencia);
    });
  });

/** Mensajes legibles: "Tela 2: Escribe el metraje". */
export function mensajesOrden(error) {
  return error.issues.map((issue) => {
    const [campo, indice] = issue.path;
    return campo === 'lineas' && typeof indice === 'number' ? `Tela ${indice + 1}: ${issue.message}` : issue.message;
  });
}
