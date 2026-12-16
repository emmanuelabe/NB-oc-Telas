// Cómo se atiende la cola de impresión en una base de datos: lo usan la app (cola.js) y el agente
// de impresión (scripts/agente-impresion.mjs), que puede vigilar varias bases a la vez.
// Recibe la conexión (PrismaClient) y la función que imprime, para no depender de una sola base.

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

/** Imprime todo lo pendiente de esa base, una solicitud a la vez y en orden de llegada. Devuelve cuántas atendió. */
export async function procesarPendientes(db, imprimir) {
  let atendidas = 0;
  for (;;) {
    const siguiente = await db.impresionEtiquetas.findFirst({
      where: { estado: 'PENDIENTE' },
      orderBy: { id: 'asc' },
      select: { id: true, etiquetas: true },
    });
    if (!siguiente) return atendidas;
    // La toma solo si sigue pendiente (por si otro programa la tomó primero).
    const tomada = await db.impresionEtiquetas.updateMany({
      where: { id: siguiente.id, estado: 'PENDIENTE' },
      data: { estado: 'IMPRIMIENDO', intentos: { increment: 1 }, motivo: null, detalle: null, terminadaEn: null },
    });
    if (!tomada.count) continue;
    let r;
    try {
      r = await imprimir(siguiente.etiquetas);
    } catch (e) {
      r = { ok: false, motivo: 'Las etiquetas de esta solicitud no se pueden imprimir.', detalle: e?.message };
    }
    await db.impresionEtiquetas.update({
      where: { id: siguiente.id },
      data: {
        estado: r.ok ? 'IMPRESA' : 'ERROR',
        motivo: r.ok ? null : String(r.motivo || '').slice(0, 500),
        detalle: r.ok || !r.detalle ? null : String(r.detalle).slice(0, 2000),
        terminadaEn: new Date(),
      },
    });
    atendidas++;
  }
}
