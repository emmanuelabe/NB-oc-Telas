import { z } from 'zod';
import { numeroRequerido } from '@/lib/validacion';
import { ESTADOS_RECEPCION_CON_PROBLEMA } from '@/lib/formato';

export const RESULTADOS = ['ACEPTADA', 'DEVUELTA'];
export const MOTIVOS = ['FUERA_TOLERANCIA', 'DEFECTOS', 'COLOR', 'REFERENCIA', 'NO_LLEGO', 'OTRO'];

const metrosRollo = numeroRequerido('Escribe los metros del rollo').pipe(
  z.number().positive('Los metros de cada rollo deben ser mayores que 0').max(100_000),
);

// Cada rollo: sus metros y si se devuelve (con su justificación). También acepta solo el número.
const rolloSchema = z.preprocess(
  (v) => (typeof v === 'object' && v !== null ? v : { metraje: v }),
  z.object({
    metraje: metrosRollo,
    devuelto: z.boolean().optional().default(false),
    // Por qué se devuelve el rollo (ej. "Poco metraje", "Destintado", "Otro: …").
    motivo: z.string().trim().max(300, 'El motivo del rollo es muy largo').optional().default(''),
  }),
);

const lineaSchema = z.object({
  ordenDetalleId: z.number().int().positive(),
  resultado: z.enum(RESULTADOS, { errorMap: () => ({ message: 'Indica si la tela se acepta o se devuelve' }) }),
  motivoDevolucion: z.enum(MOTIVOS).nullable().optional(),
  detalleDevolucion: z.string().trim().max(500, 'Las razones de la devolución son muy largas').optional().default(''),
  rollos: z.array(rolloSchema).max(500, 'Máximo 500 rollos por tela'),
  // "Se recibe parcialmente": se queda una parte (rollos devueltos y/o menos metros). Se justifica.
  parcial: z.boolean().optional().default(false),
  justificacionParcial: z.string().trim().max(500, 'La justificación de la parcialidad es muy larga').optional().default(''),
});

export const recepcionSchema = z
  .object({
    // La fecha de llegada no se recibe del navegador: la pone el servidor (hoy).
    // Solo se usa si algo no cuadra; si todo cuadra el pedido queda RECIBIDA automáticamente.
    estadoOrden: z.enum(ESTADOS_RECEPCION_CON_PROBLEMA).nullable().optional(),
    justificacionEstado: z.string().trim().max(1000, 'La justificación es muy larga').optional().default(''),
    observaciones: z.string().trim().max(1000).optional().default(''),
    lineas: z.array(lineaSchema).min(1),
  })
  .superRefine((datos, ctx) => {
    datos.lineas.forEach((linea, i) => {
      if (linea.resultado === 'ACEPTADA' && !linea.rollos.some((r) => !r.devuelto)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['lineas', i, 'rollos'],
          message: 'Para aceptar la tela debe quedar al menos un rollo sin devolver',
        });
      }
      if (linea.resultado === 'ACEPTADA' && linea.rollos.some((r) => r.devuelto) && !linea.parcial) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['lineas', i, 'rollos'],
          message: 'Para devolver rollos la tela debe recibirse parcialmente',
        });
      }
      linea.rollos.forEach((r, j) => {
        if (linea.resultado === 'ACEPTADA' && r.devuelto && (!r.motivo || r.motivo === 'Otro')) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['lineas', i, 'rollos', j],
            message: 'Escoge por qué se devuelve este rollo',
          });
        }
      });
      if (linea.resultado === 'DEVUELTA' && !linea.motivoDevolucion) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['lineas', i, 'motivoDevolucion'],
          message: 'Selecciona el motivo de la devolución',
        });
      }
      if (linea.resultado === 'DEVUELTA' && linea.motivoDevolucion === 'OTRO' && !linea.detalleDevolucion) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['lineas', i, 'detalleDevolucion'],
          message: 'Escribe las razones de la devolución',
        });
      }
    });
  });

/** Mensajes legibles: "Tela 1, rollo 3: ..." */
export function mensajesRecepcion(error) {
  return error.issues.map((issue) => {
    const [campo, i, subcampo, j] = issue.path;
    if (campo !== 'lineas' || typeof i !== 'number') return issue.message;
    const rollo = subcampo === 'rollos' && typeof j === 'number' ? `, rollo ${j + 1}` : '';
    return `Tela ${i + 1}${rollo}: ${issue.message}`;
  });
}
