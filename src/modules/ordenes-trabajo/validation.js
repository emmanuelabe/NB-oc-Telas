import { z } from 'zod';
import { esFechaValida } from '@/lib/formato';
import { SUBPROCESOS } from '@/lib/trabajo';

const texto = (max, mensaje) => z.preprocess((v) => String(v ?? '').trim(), z.string().max(max, mensaje));
const textoOpc = (max, mensaje) =>
  z.preprocess((v) => (String(v ?? '').trim() === '' ? null : String(v).trim()), z.string().max(max, mensaje).nullable());
// Celdas de las tablas de la ficha: texto libre corto ("1 1/2", "10 mts", "4x20 mm").
const celda = (max = 80) => z.preprocess((v) => String(v ?? '').trim(), z.string().max(max, 'Un dato de la tabla es muy largo'));

// Medidas de un insumo por talla (ej. { MINI: '30 cm', XXS: '32 cm' }); se guardan solo las escritas.
const medidasSchema = z
  .preprocess((v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {}), z.record(z.string().max(20), celda(30)))
  .transform((m) => Object.fromEntries(Object.entries(m).filter(([, v]) => v).slice(0, 20)));

const insumoSchema = z.object({
  insumo: celda(120),
  medida: celda(),
  cantidad: celda(),
  medidas: medidasSchema,
  // Fichas escritas antes de las medidas por talla: texto libre (ej. "MINI 30 cm, XXS 32 cm").
  porTalla: celda(300).optional(),
});

// Fila de la tabla de tallas: la proporción la pone Diseño; "real" y "totalReal" (prendas que salieron)
// los escribe Corte en la hoja de corte (en la ficha solo se conservan).
const tallaSchema = z.object({
  talla: celda(20),
  proporcion: celda(60), // con proporción por color es más larga: "BEIGE 40 / NEGRO 20"
  real: celda(20).optional(),
  totalReal: z.number().int().min(0).nullable().optional(),
});

// Precio, fecha de entrada y factura de cada tela: solo los ve y los cambia el administrador.
const telaSchema = z.object({
  tela: celda(120),
  color: celda(),
  ancho: celda(20),
  largoTrazo: celda(20),
  promedioTeorico: celda(20),
  precio: celda(30).optional(),
  fechaEntrada: celda(30).optional(),
  factura: celda(40).optional(),
});

// Imágenes de la ficha: dibujos de frente y espalda y muestras de las telas.
export const TIPOS_IMAGEN = ['frente', 'espalda', 'muestra'];
const imagenSchema = z.object({ url: z.string().max(200), tipo: z.enum(TIPOS_IMAGEN) });

const lleno = (fila) =>
  Object.entries(fila).some(([k, v]) => (k === 'medidas' ? Object.keys(v ?? {}).length > 0 : String(v ?? '').trim() !== ''));

/** Orden de trabajo escrita a mano (la ficha técnica de Diseño). */
export const ordenTrabajoSchema = z.object({
  op: texto(40, 'La OP es muy larga').pipe(z.string().min(1, 'Escribe la OP (N° de la ficha técnica)')),
  referencia: texto(60, 'La referencia es muy larga').pipe(z.string().min(1, 'Escribe la referencia de la prenda')),
  fecha: z.preprocess((v) => (String(v ?? '').trim() === '' ? null : String(v).trim()), z.string().refine(esFechaValida, 'Fecha no válida').nullable()),
  molde: textoOpc(60, 'El molde es muy largo'),
  plu: textoOpc(60, 'El PLU es muy largo'),
  descripcion: textoOpc(1000, 'La descripción es muy larga'),
  lavado: textoOpc(500, 'La instrucción de lavado es muy larga'),
  hilos: textoOpc(500, 'Lo de hilos es muy largo'),
  procesos: textoOpc(500, 'Los procesos son muy largos'),
  marquilla: textoOpc(300, 'Lo de la marquilla es muy largo'),
  especificaciones: textoOpc(5000, 'Las especificaciones son muy largas'),
  insumos: z.preprocess((v) => (Array.isArray(v) ? v : []), z.array(insumoSchema).max(40, 'Máximo 40 insumos')).transform((l) => l.filter(lleno)),
  tallas: z.preprocess((v) => (Array.isArray(v) ? v : []), z.array(tallaSchema).max(20, 'Máximo 20 tallas')).transform((l) => l.filter(lleno)),
  telas: z.preprocess((v) => (Array.isArray(v) ? v : []), z.array(telaSchema).max(20, 'Máximo 20 telas')).transform((l) => l.filter(lleno)),
  imagenes: z.preprocess((v) => (Array.isArray(v) ? v : []), z.array(imagenSchema).max(12, 'Máximo 12 imágenes')),
});

/** Editor de tallas de la ficha: la proporción que se veía (antes) y la nueva de cada talla que cambió. */
export const edicionTallasSchema = z
  .array(z.object({ talla: celda(20).pipe(z.string().min(1, 'Falta el nombre de una talla')), antes: celda(60), proporcion: celda(60) }))
  .min(1, 'No se cambió ninguna talla')
  .max(20, 'Máximo 20 tallas');

export const tipoSubprocesoSchema = z.enum(SUBPROCESOS, { errorMap: () => ({ message: 'Subproceso no válido' }) });

/** Personas que empiezan (o se suman) a un subproceso: al menos una. */
export const personasSchema = z.preprocess(
  (v) => [...new Set((Array.isArray(v) ? v : [v]).map(Number).filter((n) => Number.isInteger(n) && n > 0))],
  z.array(z.number()).min(1, 'Escoge quién lo hace (al menos una persona)').max(30, 'Demasiadas personas'),
);

/** Corrección de la hora de un tramo: inicio y fin (hora de Colombia, del formulario) y el motivo. */
export const correccionSchema = z
  .object({
    inicio: z.string().refine((v) => Number.isFinite(Date.parse(v)), 'Hora de inicio no válida'),
    fin: z.preprocess((v) => (String(v ?? '').trim() === '' ? null : v), z.string().refine((v) => Number.isFinite(Date.parse(v)), 'Hora final no válida').nullable()),
    motivo: texto(300, 'El motivo es muy largo').pipe(z.string().min(5, 'Escribe por qué se corrige la hora')),
  })
  .superRefine((d, ctx) => {
    const a = Date.parse(d.inicio);
    const b = d.fin ? Date.parse(d.fin) : null;
    if (b !== null && b <= a) ctx.addIssue({ code: 'custom', path: ['fin'], message: 'La hora final debe ser después de la de inicio' });
    if (a > Date.now() + 60_000 || (b !== null && b > Date.now() + 60_000)) {
      ctx.addIssue({ code: 'custom', path: ['inicio'], message: 'Las horas no pueden ser en el futuro' });
    }
  });

/**
 * Autorización del administrador de cortes para usar un rollo de una tela que no está en la ficha:
 * su nombre y su cédula (solo números), y el motivo si lo quiere escribir.
 */
export const autorizacionSchema = z.object({
  nombre: texto(120, 'El nombre es muy largo').pipe(z.string().min(3, 'Escribe el nombre del administrador de cortes')),
  cedula: z.preprocess(
    (v) => String(v ?? '').replace(/[\s.]/g, ''),
    z.string().regex(/^\d{5,12}$/, 'Escribe la cédula del administrador (solo números, sin puntos)'),
  ),
  motivo: textoOpc(300, 'El motivo es muy largo'),
});
