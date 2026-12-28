import { z } from 'zod';
import { numeroRequerido, textoOpcional } from '@/lib/validacion';
import { leerNumero } from '@/lib/numeros';
import { normalizarColor, DECISIONES_TELA } from '@/lib/reglas';
import { esFechaValida, ESTADOS_DESTINO_MANUAL, MOTIVOS_DEVOLUCION } from '@/lib/formato';

export const MIN_JUSTIFICACION = 10;

// Motivos para devolver una tela que sí llegó ("No llegó" es otra respuesta).
const MOTIVOS_SI_LLEGO = Object.keys(MOTIVOS_DEVOLUCION).filter((m) => m !== 'NO_LLEGO');

export const cambioEstadoSchema = z.object({
  estado: z.enum(ESTADOS_DESTINO_MANUAL, { errorMap: () => ({ message: 'Selecciona un estado válido' }) }),
  justificacion: z.string().trim().max(1000, 'La justificación es muy larga').optional().default(''),
  // Al pasar a Recibida: qué pasó con cada tela { [ordenDetalleId]: { decision, motivo } }.
  telas: z
    .record(
      z.object({
        decision: z.enum(Object.keys(DECISIONES_TELA), { errorMap: () => ({ message: 'Responde qué pasó con cada tela' }) }),
        motivo: z.enum(MOTIVOS_SI_LLEGO).nullable().optional(),
      }),
    )
    .optional()
    .default({}),
});

const metrosYPrecio = {
  metraje: numeroRequerido('Escribe el metraje').pipe(
    z.number().positive('El metraje debe ser mayor que 0').max(10_000_000),
  ),
  precioUnitario: numeroRequerido('Escribe el precio').pipe(
    z.number().nonnegative('El precio no puede ser negativo').max(1_000_000_000),
  ),
};

const lineaSchema = z.object({
  referencia: z
    .string({ required_error: 'La referencia es obligatoria' })
    .trim()
    .min(1, 'La referencia es obligatoria')
    .max(60, 'La referencia es muy larga')
    .transform((s) => s.toUpperCase()),
  nombre: z.string().trim().max(150, 'El nombre es muy largo').optional().default(''),
  // Color (opcional): la tela se identifica por referencia + color.
  color: z.preprocess((v) => normalizarColor(v), z.string().max(60, 'El color es muy largo').nullable()),
  ...metrosYPrecio,
  // Opcionales: composición (ej. 95% algodón 5% elastano) y ancho en metros (ej. 1,50).
  composicion: textoOpcional(z.string().max(200, 'La composición es muy larga')),
  ancho: z.preprocess(
    (v) => {
      if (v === undefined || v === null || String(v).trim() === '') return null;
      return leerNumero(v);
    },
    z
      .number({ invalid_type_error: 'El ancho debe ser un número en metros, ej.: 1,50' })
      .positive('El ancho debe ser mayor que 0')
      .max(10, 'El ancho va en metros (ej.: 1,50)')
      .nullable(),
  ),
});

export const ordenSchema = z
  .object({
    proveedorId: numeroRequerido('Selecciona un proveedor').pipe(
      z.number().int().positive('Selecciona un proveedor'),
    ),
    fecha: z.string().refine(esFechaValida, 'La fecha de la orden no es válida'),
    // Fecha de entrada (opcional): vacío = sin fecha.
    fechaProgramada: z.preprocess(
      (v) => (typeof v === 'string' && v.trim() ? v.trim() : null),
      z.string().refine(esFechaValida, 'La fecha de entrada no es válida').nullable(),
    ),
    observaciones: z.string().trim().max(1000).optional().default(''),
    lineas: z.array(lineaSchema).min(1, 'Agrega al menos una tela'),
  })
  .superRefine((datos, ctx) => {
    if (datos.fechaProgramada && datos.fechaProgramada < datos.fecha) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['fechaProgramada'],
        message: 'La fecha de entrada no puede ser anterior a la fecha de la orden',
      });
    }
    const vistas = new Set();
    datos.lineas.forEach((linea, i) => {
      const clave = `${linea.referencia}|${linea.color ?? ''}`;
      if (vistas.has(clave)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['lineas', i, 'referencia'],
          message: `La tela ${linea.referencia}${linea.color ? ` ${linea.color}` : ''} está repetida en la orden`,
        });
      }
      vistas.add(clave);
    });
  });

/** Editar una orden pendiente: solo datos pequeños. El proveedor y las telas no se cambian. */
export const edicionSchema = z.object({
  // Día en que debe llegar (opcional): vacío = sin fecha.
  fechaProgramada: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() ? v.trim() : null),
    z.string().refine(esFechaValida, 'La fecha de llegada no es válida').nullable(),
  ),
  observaciones: z.string().trim().max(1000).optional().default(''),
  lineas: z.array(z.object({ id: z.number().int().positive(), ...metrosYPrecio })).min(1),
});

/** Mensajes legibles: "Tela 2: Escribe el metraje". */
export function mensajesOrden(error) {
  return error.issues.map((issue) => {
    const [campo, indice] = issue.path;
    return campo === 'lineas' && typeof indice === 'number' ? `Tela ${indice + 1}: ${issue.message}` : issue.message;
  });
}
