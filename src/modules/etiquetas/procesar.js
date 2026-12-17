// Cómo se atiende la cola de impresión en una base de datos: lo usan la app (cola.js) y el agente
// de impresión (scripts/agente-impresion.mjs), que puede vigilar varias bases a la vez.
// Recibe la conexión (PrismaClient) y la función que imprime, para no depender de una sola base.
import { validarEtiquetas } from './brother';

const POR_TRABAJO = 300; // stickers máximos en un solo trabajo de la Brother
const POR_VUELTA = 50; // solicitudes que se toman de una vez

/** Las que quedaron "imprimiendo" porque el programa se apagó: no se sabe si salieron. */
export async function marcarInterrumpidas(db) {
  const r = await db.impresionEtiquetas.updateMany({
    where: { estado: 'IMPRIMIENDO' },
    data: {
      estado: 'ERROR',
      motivo: 'Se interrumpió porque el programa de impresión se apagó o se reinició. Revisa si salieron y, si no, toca Reintentar.',
      terminadaEn: new Date(),
    },
  });
  return r.count;
}

/**
 * Toma de una sola vez todas las pendientes (en orden de llegada) y las deja "imprimiendo".
 * Es una sola consulta: desde el PC de la Brother cada ida y vuelta a la base cuenta.
 * SKIP LOCKED: si otro programa está tomando las mismas, cada una la toma solo uno.
 */
function tomarPendientes(db) {
  return db.$queryRaw`
    UPDATE "impresiones_etiquetas" AS i
    SET "estado" = 'IMPRIMIENDO'::"EstadoImpresion", "intentos" = i."intentos" + 1,
        "motivo" = NULL, "detalle" = NULL, "terminada_en" = NULL
    WHERE i."id" IN (
      SELECT "id" FROM "impresiones_etiquetas"
      WHERE "estado" = 'PENDIENTE'::"EstadoImpresion"
      ORDER BY "id"
      LIMIT ${POR_VUELTA}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING i."id", i."etiquetas"`;
}

/** Junta solicitudes seguidas en trabajos de hasta POR_TRABAJO stickers (sin partir ninguna). */
function agrupar(solicitudes) {
  const grupos = [];
  let actual = null;
  for (const s of solicitudes) {
    if (!actual || actual.etiquetas.length + s.etiquetas.length > POR_TRABAJO) grupos.push((actual = { ids: [], etiquetas: [] }));
    actual.ids.push(s.id);
    actual.etiquetas.push(...s.etiquetas);
  }
  return grupos;
}

async function terminar(db, ids, r) {
  await db.impresionEtiquetas.updateMany({
    where: { id: { in: ids } },
    data: {
      estado: r.ok ? 'IMPRESA' : 'ERROR',
      motivo: r.ok ? null : String(r.motivo || '').slice(0, 500),
      detalle: r.ok || !r.detalle ? null : String(r.detalle).slice(0, 2000),
      terminadaEn: new Date(),
    },
  });
}

/**
 * Imprime todo lo pendiente de esa base. Las solicitudes que llegaron juntas salen en un solo
 * trabajo de la Brother (así no se queda quieta entre una y otra); cada una guarda su estado.
 * alTerminar({ ids, cantidad, ok, motivo, tiempos, ms }) se llama por cada trabajo (para el registro).
 * Devuelve cuántas solicitudes atendió.
 */
export async function procesarPendientes(db, imprimir, alTerminar = null) {
  let atendidas = 0;
  for (;;) {
    const tomadas = (await tomarPendientes(db)).sort((a, b) => a.id - b.id);
    if (!tomadas.length) return atendidas;
    // Las que tienen etiquetas dañadas se marcan solas con error, sin dañar el trabajo de las demás.
    const buenas = [];
    for (const s of tomadas) {
      try {
        buenas.push({ id: s.id, etiquetas: validarEtiquetas(s.etiquetas) });
      } catch (e) {
        await terminar(db, [s.id], { ok: false, motivo: 'Las etiquetas de esta solicitud no se pueden imprimir.', detalle: e?.message });
      }
    }
    for (const g of agrupar(buenas)) {
      const inicio = Date.now();
      let r;
      try {
        r = await imprimir(g.etiquetas);
      } catch (e) {
        r = { ok: false, motivo: 'Las etiquetas de esta solicitud no se pueden imprimir.', detalle: e?.message };
      }
      await terminar(db, g.ids, r);
      alTerminar?.({ ids: g.ids, cantidad: g.etiquetas.length, ok: r.ok, motivo: r.motivo, tiempos: r.tiempos, ms: Date.now() - inicio });
    }
    atendidas += tomadas.length;
  }
}
