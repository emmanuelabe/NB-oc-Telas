import { z } from 'zod';
import { numeroRequerido } from '@/lib/validacion';
import { esFechaValida, ESTADOS_RECEPCION_CON_PROBLEMA } from '@/lib/formato';

export const RESULTADOS = ['ACEPTADA', 'DEVUELTA'];
export const MOTIVOS = ['FUERA_TOLERANCIA', 'DEFECTOS', 'COLOR', 'REFERENCIA', 'NO_LLEGO', 'OTRO'];

const metrosRollo = numeroRequerido('Escribe los metros del rollo').pipe(
  z.number().positive('Los metros de cada rollo deben ser mayores que 0').max(100_000),
);

const lineaSchema = z.object({
  ordenDetalleId: z.number().int().positive(),
  resultado: z.enum(RESULTADOS, { errorMap: () => ({ message: 'Indica si la tela se acepta o se devuelve' }) }),
  motivoDevolucion: z.enum(MOTIVOS).nullable().optional(),
  detalleDevolucion: z.string().trim().max(500, 'Las razones de la devolución son muy largas').optional().default(''),
  rollos: z.array(metrosRollo).max(500, 'Máximo 500 rollos por tela'),
});

export const recepcionSchema = z
  .object({
    fechaLlegada: z.string().refine(esFechaValida, 'Escribe la fecha de llegada'),
    // Solo se usa si algo no cuadra; si todo cuadra el pedido queda RECIBIDA automáticamente.
    estadoOrden: z.enum(ESTADOS_RECEPCION_CON_PROBLEMA).nullable().optional(),
    justificacionEstado: z.string().trim().max(1000, 'La justificación es muy larga').optional().default(''),
    observaciones: z.string().trim().max(1000).optional().default(''),
    lineas: z.array(lineaSchema).min(1),
  })
  .superRefine((datos, ctx) => {
    datos.lineas.forEach((linea, i) => {
      if (linea.resultado === 'ACEPTADA' && linea.rollos.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['lineas', i, 'rollos'],
          message: 'Para aceptar la tela registra al menos un rollo',
        });
      }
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
