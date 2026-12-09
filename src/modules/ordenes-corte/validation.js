import { z } from 'zod';
import { esFechaValida } from '@/lib/formato';
import { TALLAS_CORTE, MAX_TRAZOS } from '@/lib/corte';

const vacioANull = (v) => (v === '' || v === undefined || v === null ? null : v);
const texto = (max, mensaje) => z.preprocess((v) => String(v ?? '').trim(), z.string().max(max, mensaje));
const textoOpc = (max, mensaje) =>
  z.preprocess((v) => (String(v ?? '').trim() === '' ? null : String(v).trim()), z.string().max(max, mensaje).nullable());
// Número opcional ("" -> null), no negativo, con máximo 2 decimales.
const numOpc = (mensaje, max = 99999) =>
  z.preprocess(
    (v) => (vacioANull(v) === null ? null : Number(String(v).replace(',', '.'))),
    z.number({ invalid_type_error: mensaje }).min(0, mensaje).max(max, mensaje).nullable(),
  );
const enteroOpc = (mensaje) =>
  z.preprocess(
    (v) => (vacioANull(v) === null ? null : Number(v)),
    z.number({ invalid_type_error: mensaje }).int(mensaje).min(0, mensaje).max(100000, mensaje).nullable(),
  );

const colorSchema = z.object({
  color: texto(80, 'El color es muy largo').pipe(z.string().min(1, 'Escribe el color')),
  tallas: z.object(Object.fromEntries(TALLAS_CORTE.map((t) => [t, enteroOpc(`Cantidad no válida en talla ${t}`)]))),
  observacion: textoOpc(300, 'La observación es muy larga'),
});

const trazoSchema = z.object({
  largo: numOpc('Largo de trazo no válido', 100),
  espigas: textoOpc(80, 'Las espigas son muy largas'),
});

const tendidoSchema = z.object({
  // Rollos del inventario de esta tela (opcional): [{ tipo: 'R' (de pedido) | 'SOC' (sin OC), id }].
  rollos: z
    .array(z.object({ tipo: z.enum(['R', 'SOC']), id: z.number().int().positive() }))
    .max(300, 'Máximo 300 rollos por tela')
    .optional()
    .default([]),
  tela: texto(150, 'El nombre de la tela es muy largo').pipe(z.string().min(1, 'Escribe la tela')),
  color: textoOpc(80, 'El color es muy largo'),
  metros: z.preprocess(
    (v) => (vacioANull(v) === null ? undefined : Number(String(v).replace(',', '.'))),
    z.number({ required_error: 'Escribe los metros de la tela', invalid_type_error: 'Metros no válidos' }).min(0, 'Metros no válidos').max(99999999, 'Metros no válidos'),
  ),
  capas: z.array(enteroOpc('Capas no válidas')).max(MAX_TRAZOS, `Máximo ${MAX_TRAZOS} trazos`),
  retazo: numOpc('Retazo no válido'),
});

export const ordenCorteSchema = z
  .object({
    fecha: z.string().refine(esFechaValida, 'Fecha no válida'),
    // Referencia de la tela (su nombre en mayúscula, ej. JACQUARD).
    referencia: texto(150, 'La referencia es muy larga').pipe(z.string().min(1, 'Escoge la referencia')),
    op: texto(40, 'La OP es muy larga').pipe(z.string().min(1, 'Escribe la OP (orden de producción)')),
    tela: textoOpc(200, 'La tela es muy larga'),
    color: textoOpc(200, 'El color es muy largo'),
    descripcion: textoOpc(300, 'La descripción es muy larga'),
    observaciones: textoOpc(2000, 'Las observaciones son muy largas'),
    lotesDiferentes: z.boolean().default(false),
    autorizadoPor: textoOpc(120, 'El nombre es muy largo'),
    // Cortadores de la orden (pueden ser varios).
    cortadorIds: z.preprocess(
      (v) => [...new Set((Array.isArray(v) ? v : []).map(Number))],
      z.array(z.number().int().positive('Cortador no válido')).max(50, 'Demasiados cortadores'),
    ),
    colores: z.array(colorSchema).max(30, 'Máximo 30 colores'),
    trazos: z.array(trazoSchema).max(MAX_TRAZOS, `Máximo ${MAX_TRAZOS} trazos`),
    tendidos: z.array(tendidoSchema).max(60, 'Máximo 60 telas en el tendido'),
  })
  .superRefine((d, ctx) => {
    if (d.lotesDiferentes && !d.autorizadoPor) {
      ctx.addIssue({ code: 'custom', path: ['autorizadoPor'], message: 'Los lotes son diferentes: escribe quién autorizó el corte' });
    }
    // Un mismo rollo no puede ir en dos filas del tendido.
    const vistos = new Set();
    d.tendidos.forEach((t, i) => {
      for (const r of t.rollos) {
        const clave = `${r.tipo}-${r.id}`;
        if (vistos.has(clave)) ctx.addIssue({ code: 'custom', path: ['tendidos', i, 'rollos'], message: 'Un rollo está repetido en el tendido' });
        vistos.add(clave);
      }
    });
    // Si se tendieron capas en un trazo, ese trazo debe tener su largo.
    d.tendidos.forEach((t) => {
      t.capas.forEach((c, k) => {
        if (c && !d.trazos[k]?.largo) {
          ctx.addIssue({ code: 'custom', path: ['trazos', k, 'largo'], message: `El trazo ${k + 1} tiene capas: escribe su largo (fila TRAZO)` });
        }
      });
    });
  });
