import { z } from 'zod';
import { esFechaValida } from '@/lib/formato';
import { TALLAS_CORTE, MAX_TRAZOS, TIEMPO_MINIMO_CORTE } from '@/lib/corte';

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
  // Tela (una de las telas de la orden) y uno de sus colores guardados en Telas.
  tela: texto(150, 'La tela es muy larga').pipe(z.string().min(1, 'Escoge la tela')),
  // (vacío solo si esa tela no tiene color: se revisa contra el catálogo al guardar).
  color: texto(80, 'El color es muy largo'),
  tallas: z.object(Object.fromEntries(TALLAS_CORTE.map((t) => [t, enteroOpc(`Cantidad no válida en talla ${t}`)]))),
  observacion: textoOpc(300, 'La observación es muy larga'),
  // Código del rollo de la fila: solo en hojas viejas (ahora la fila es de la tela, con todos sus rollos).
  rollo: textoOpc(20, 'El código del rollo es muy largo'),
});

const trazoSchema = z.object({
  largo: numOpc('Largo de trazo no válido', 100),
  espigas: textoOpc(80, 'Las espigas son muy largas'),
});

const tendidoSchema = z.object({
  // Rollos del inventario de esta tela (opcional): [{ tipo: 'R' (de pedido) | 'SOC' (sin OC), id }],
  // con lo que se usó de cada uno: metros usados, o que se gastó todo, o (si el rollo no tenía metros
  // anotados) cuántos quedaron. Sin nada anotado, el rollo queda en corte.
  rollos: z
    .array(
      z.object({
        tipo: z.enum(['R', 'SOC']),
        id: z.number().int().positive(),
        usados: numOpc('Metros usados no válidos', 99999999),
        gastoTodo: z.boolean().optional().default(false),
        quedan: numOpc('Metros que quedaron no válidos', 99999999),
      }),
    )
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
  // Sesgos (opcional): metros de tela que se usaron en sesgos.
  sesgo: numOpc('Sesgos no válidos'),
  // Escritos a mano (vacíos = los que calcula la app). La diferencia va negativa si sobró y positiva si faltó.
  extendidosReal: numOpc('Metros extendidos no válidos', 99999999),
  diferenciaReal: z.preprocess(vacioANull, z.number({ invalid_type_error: 'Sobrante o faltante no válido' }).min(-99999999, 'Sobrante no válido').max(99999999, 'Faltante no válido').nullable()),
});

export const ordenCorteSchema = z
  .object({
    fecha: z.string().refine(esFechaValida, 'Fecha no válida'),
    // Referencia de la tela (su nombre en mayúscula, ej. JACQUARD).
    referencia: texto(150, 'La referencia es muy larga').pipe(z.string().min(1, 'Escoge la referencia')),
    // La OP la asigna el sistema al crear la orden (no se escribe).
    // Telas de la orden (una o más referencias, ej. SATIN y LICRA).
    telas: z.preprocess(
      (v) => [...new Set((Array.isArray(v) ? v : []).map((t) => String(t ?? '').trim()).filter(Boolean))],
      z
        .array(z.string().max(150, 'El nombre de la tela es muy largo'))
        .min(1, 'Escoge al menos una tela para la orden')
        .max(20, 'Máximo 20 telas por orden')
        .refine((l) => l.join(', ').length <= 200, 'Son demasiadas telas para una orden'),
    ),
    color: textoOpc(200, 'El color es muy largo'),
    descripcion: textoOpc(300, 'La descripción es muy larga'),
    observaciones: textoOpc(2000, 'Las observaciones son muy largas'),
    lotesDiferentes: z.boolean().default(false),
    // Temporizador del corte: segundos acumulados y, si está corriendo, desde cuándo (fecha ISO).
    tiempoSegundos: z.preprocess(
      (v) => (vacioANull(v) === null ? 0 : Number(v)),
      z.number().int('Tiempo no válido').min(0, 'Tiempo no válido').max(100_000_000, 'Tiempo no válido'),
    ),
    cronometroDesde: z.preprocess(
      (v) => (vacioANull(v) === null ? null : v),
      z
        .string()
        .refine((v) => {
          const t = new Date(v).getTime();
          // Fecha real, no futura (con 5 minutos de margen por diferencia de relojes).
          return Number.isFinite(t) && t > Date.UTC(2020, 0, 1) && t <= Date.now() + 5 * 60 * 1000;
        }, 'Hora de inicio del temporizador no válida')
        .nullable(),
    ),
    autorizadoPor: textoOpc(120, 'El nombre es muy largo'),
    // Hoja de cierre de una orden de trabajo: su tiempo y su personal salen de los subprocesos.
    ordenTrabajoId: z.preprocess((v) => (vacioANull(v) === null ? null : Number(v)), z.number().int().positive('Orden de trabajo no válida').nullable()).default(null),
    // Fila REAL de las tallas de la ficha técnica (la escribe el encargado de cortes): { S: '3', M: '4', … }.
    tallasReal: z
      .preprocess(
        (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {}),
        z.record(z.string().max(20), z.preprocess((x) => String(x ?? '').trim(), z.string().max(20, 'La fila REAL de una talla es muy larga'))),
      )
      .refine((r) => Object.keys(r).length <= 30, 'Demasiadas tallas en la fila REAL')
      .default({}),
    // Total de prendas que salieron de cada talla (vacío = el de la tabla de prendas o el de la proporción).
    tallasTotal: z
      .preprocess(
        (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {}),
        z.record(z.string().max(20), enteroOpc('Total de prendas de una talla no válido')),
      )
      .refine((r) => Object.keys(r).length <= 30, 'Demasiadas tallas en el total de prendas')
      .default({}),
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
    // Cada fila de prendas debe ser de una de las telas de la orden.
    d.colores.forEach((c, i) => {
      if (c.tela && !d.telas.includes(c.tela)) {
        ctx.addIssue({ code: 'custom', path: ['colores', i, 'tela'], message: `La tela ${c.tela} no está en las telas de la orden` });
      }
    });
    // Para guardar: el temporizador debe estar parado y tener al menos 1 minuto (no en la hoja de
    // una orden de trabajo, que cuenta su tiempo en los subprocesos).
    if (d.ordenTrabajoId) {
      // sin cronómetro
    } else if (d.cronometroDesde) {
      ctx.addIssue({ code: 'custom', path: ['cronometroDesde'], message: 'Para guardar, primero paren el cronómetro (botón Parar)' });
    } else if (d.tiempoSegundos < TIEMPO_MINIMO_CORTE) {
      ctx.addIssue({ code: 'custom', path: ['tiempoSegundos'], message: 'El cronómetro debe tener al menos 1 minuto para guardar la orden' });
    }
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
