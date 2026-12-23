// Órdenes de trabajo de Corte: subprocesos, estados y cálculo de tiempos. Se usa en el servidor y en
// el navegador (no habla con la base de datos).
//
// Cómo se cuenta el tiempo:
// - Cada persona que trabaja en un subproceso tiene "tramos": desde que empieza hasta que para.
// - Tiempo del subproceso = el tiempo en que hubo AL MENOS una persona trabajando (si dos personas
//   trabajan a la vez, esa hora cuenta una vez). Horas-persona = la suma de los tramos de todos.
// - Suma de los subprocesos = tiempo de Trazo + Extendido + Corte + Tiqueteo (y Corte cenefa, si la orden lo lleva).
// - De principio a fin = desde que empezó el primer tramo hasta que terminó el último.

/** Subprocesos en su orden. Trazo va primero; los demás se abren cuando Trazo termina. */
export const SUBPROCESOS = ['TRAZO', 'EXTENDIDO', 'CORTE', 'CORTE_CENEFA', 'TIQUETEO'];

/** Los que no llevan todas las órdenes: los agrega el administrador de cortes si la referencia los necesita. */
export const SUBPROCESOS_OPCIONALES = ['CORTE_CENEFA'];
/** Los de todas las órdenes de trabajo. */
export const SUBPROCESOS_FIJOS = SUBPROCESOS.filter((t) => !SUBPROCESOS_OPCIONALES.includes(t));

/** Subprocesos que lleva una orden (o varias juntas), en su orden: los de siempre y los que le agregaron. */
export const subprocesosDe = (subprocesos = []) =>
  SUBPROCESOS.filter((t) => SUBPROCESOS_FIJOS.includes(t) || subprocesos.some((s) => s.tipo === t));

/** "Trazo, Extendido, Corte y Tiqueteo" */
export const nombresSubprocesos = (tipos) =>
  new Intl.ListFormat('es', { type: 'conjunction' }).format(tipos.map((t) => NOMBRE_SUBPROCESO[t]));

export const NOMBRE_SUBPROCESO = {
  TRAZO: 'Trazo',
  EXTENDIDO: 'Extendido',
  CORTE: 'Corte',
  CORTE_CENEFA: 'Corte cenefa',
  TIQUETEO: 'Tiqueteo',
};

/** Qué hace cada subproceso (se muestra debajo de su nombre). */
export const QUE_HACE = {
  TRAZO: 'Traza los moldes de la referencia que manda Diseño',
  EXTENDIDO: 'Extiende las telas que pide la referencia',
  CORTE: 'Corta a medida los trazos',
  CORTE_CENEFA: 'Corta las cenefas de la referencia',
  TIQUETEO: 'Enumera las piezas de cada prenda para no mezclarlas',
};

export const ESTADOS_TRABAJO = {
  PENDIENTE: 'Pendiente',
  EN_PROCESO: 'En proceso',
  FINALIZADA: 'Finalizada',
  ANULADA: 'Anulada',
  HISTORICA: 'Histórica',
};

export const ESTADOS_SUBPROCESO = {
  SIN_INICIAR: 'Sin iniciar',
  BLOQUEADO: 'Espera a Trazo',
  EN_CURSO: 'En curso',
  PAUSADO: 'En pausa',
  TERMINADO: 'Terminado',
};

/** Por qué se cerró un tramo de tiempo. */
export const CIERRES_TRAMO = {
  PAUSA: 'Pausa',
  TERMINADO: 'Terminó el subproceso',
  OTRA_TAREA: 'Empezó otra tarea',
  JORNADA: 'Pausa sola a la hora de salida',
  QUITADO: 'Salió del subproceso',
};

// Avisos de olvido en el tablero.
export const ALERTA_CORRIENDO_HORAS = 4; // un subproceso corriendo más de 4 h seguidas
export const ALERTA_PAUSA_HORAS = 24; // un subproceso en pausa por más de un día

const ms = (v) => (v instanceof Date ? v.getTime() : new Date(v).getTime());

/**
 * Segundos en que hubo al menos una persona trabajando: unión de los tramos (los abiertos cuentan
 * hasta `ahora`). tramos = [{ inicio, fin }] con fechas o textos ISO.
 */
export function segundosUnion(tramos = [], ahora = Date.now()) {
  const rangos = tramos
    .map((t) => [ms(t.inicio), t.fin ? ms(t.fin) : ahora])
    .filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b > a)
    .sort((x, y) => x[0] - y[0]);
  let total = 0;
  let desde = null;
  let hasta = null;
  for (const [a, b] of rangos) {
    if (hasta === null || a > hasta) {
      if (hasta !== null) total += hasta - desde;
      desde = a;
      hasta = b;
    } else if (b > hasta) {
      hasta = b;
    }
  }
  if (hasta !== null) total += hasta - desde;
  return Math.floor(total / 1000);
}

/** Suma de los tramos (horas-persona), en segundos. */
export function segundosPersona(tramos = [], ahora = Date.now()) {
  return Math.floor(
    tramos.reduce((s, t) => {
      const a = ms(t.inicio);
      const b = t.fin ? ms(t.fin) : ahora;
      return s + (Number.isFinite(a) && Number.isFinite(b) && b > a ? b - a : 0);
    }, 0) / 1000,
  );
}

/** Estado de un subproceso según sus tramos. sub = { tipo, iniciadoEn, terminadoEn, tramos } */
export function estadoSubproceso(sub, subprocesos = []) {
  if (sub.terminadoEn) return 'TERMINADO';
  if ((sub.tramos ?? []).some((t) => !t.fin)) return 'EN_CURSO';
  if (sub.iniciadoEn) return 'PAUSADO';
  if (sub.tipo !== 'TRAZO' && !trazoTerminado(subprocesos)) return 'BLOQUEADO';
  return 'SIN_INICIAR';
}

export const trazoTerminado = (subprocesos = []) => Boolean(subprocesos.find((s) => s.tipo === 'TRAZO')?.terminadoEn);

/**
 * ¿Se puede iniciar (o continuar) este subproceso? Solo con la orden en proceso; Trazo siempre va
 * primero y los demás esperan a que Trazo termine.
 */
export function puedeTrabajar(estadoOrden, tipo, subprocesos = []) {
  if (estadoOrden !== 'EN_PROCESO') return { ok: false, motivo: 'La orden de trabajo no está en proceso' };
  const sub = subprocesos.find((s) => s.tipo === tipo);
  if (sub?.terminadoEn) return { ok: false, motivo: `${NOMBRE_SUBPROCESO[tipo]} ya terminó` };
  if (tipo !== 'TRAZO' && !trazoTerminado(subprocesos)) {
    return { ok: false, motivo: 'Primero el encargado de trazo debe terminar el Trazo' };
  }
  return { ok: true };
}

/** Personas que están trabajando ahora en un subproceso (tramos abiertos). */
export const personasActivas = (sub) => (sub.tramos ?? []).filter((t) => !t.fin).map((t) => t.cortador);

/** Personas que trabajaron en un subproceso (sin repetir), con sus horas. */
export function personasDe(sub, ahora = Date.now()) {
  const porId = new Map();
  for (const t of sub.tramos ?? []) {
    const p = porId.get(t.cortador.id) ?? { ...t.cortador, tramos: [] };
    p.tramos.push(t);
    porId.set(t.cortador.id, p);
  }
  return [...porId.values()]
    .map((p) => ({ id: p.id, nombre: p.nombre, cargo: p.cargo, segundos: segundosPersona(p.tramos, ahora), activo: p.tramos.some((t) => !t.fin) }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre));
}

/**
 * Tiempos de una orden de trabajo:
 * { porSubproceso: { TRAZO: s, … }, suma, principioAFin, horasPersona, inicio, fin }
 */
export function resumenTiempos(subprocesos = [], ahora = Date.now()) {
  const porSubproceso = Object.fromEntries(
    SUBPROCESOS.map((tipo) => [tipo, segundosUnion(subprocesos.find((s) => s.tipo === tipo)?.tramos ?? [], ahora)]),
  );
  const todos = subprocesos.flatMap((s) => s.tramos ?? []);
  const inicios = todos.map((t) => ms(t.inicio)).filter(Number.isFinite);
  const fines = todos.map((t) => (t.fin ? ms(t.fin) : ahora)).filter(Number.isFinite);
  const inicio = inicios.length ? Math.min(...inicios) : null;
  const fin = fines.length ? Math.max(...fines) : null;
  return {
    porSubproceso,
    suma: Object.values(porSubproceso).reduce((s, n) => s + n, 0),
    principioAFin: inicio !== null && fin !== null ? Math.floor((fin - inicio) / 1000) : 0,
    horasPersona: segundosPersona(todos, ahora),
    inicio: inicio !== null ? new Date(inicio).toISOString() : null,
    fin: fin !== null ? new Date(fin).toISOString() : null,
  };
}

/**
 * Tiempos de la orden para el reporte: una fila por subproceso con quiénes lo hicieron (y cuánto
 * trabajó cada uno), cuándo empezó y terminó y cuánto duró; más el total (la suma de todos) y de
 * principio a fin. -> { filas: [{ tipo, nombre, personas, inicio, fin, segundos }], suma, principioAFin, horasPersona }
 */
export function tiemposDeLaOrden(subprocesos = [], ahora = Date.now()) {
  const r = resumenTiempos(subprocesos, ahora);
  const filas = subprocesosDe(subprocesos).map((tipo) => {
    const sub = subprocesos.find((s) => s.tipo === tipo) ?? { tipo, tramos: [] };
    const tramos = sub.tramos ?? [];
    const inicios = tramos.map((t) => ms(t.inicio));
    const fines = tramos.map((t) => (t.fin ? ms(t.fin) : null)).filter((x) => x !== null);
    return {
      tipo,
      nombre: NOMBRE_SUBPROCESO[tipo],
      personas: personasDe(sub, ahora),
      inicio: inicios.length ? new Date(Math.min(...inicios)).toISOString() : null,
      // Si sigue corriendo, aún no tiene fin.
      fin: tramos.length && tramos.every((t) => t.fin) ? new Date(Math.max(...fines)).toISOString() : null,
      segundos: r.porSubproceso[tipo],
    };
  });
  return { filas, suma: r.suma, principioAFin: r.principioAFin, horasPersona: r.horasPersona };
}

// Datos de cada tela de la ficha que solo ve el administrador.
export const CAMPOS_PRECIO = ['precio', 'fechaEntrada', 'factura'];

/** La orden sin los precios de sus telas (para quien no es administrador). */
export function sinPrecios(orden) {
  return {
    ...orden,
    telas: (orden.telas ?? []).map((t) => Object.fromEntries(Object.entries(t).filter(([k]) => !CAMPOS_PRECIO.includes(k)))),
    precios: [],
  };
}

/** Aviso de olvido de un subproceso, o null. */
export function alertaSubproceso(sub, ahora = Date.now()) {
  const estado = estadoSubproceso(sub);
  const tramos = sub.tramos ?? [];
  if (estado === 'EN_CURSO') {
    const desde = Math.min(...tramos.filter((t) => !t.fin).map((t) => ms(t.inicio)));
    if (ahora - desde > ALERTA_CORRIENDO_HORAS * 3600 * 1000) return `Lleva más de ${ALERTA_CORRIENDO_HORAS} h corriendo: revisen si se les olvidó pausar`;
  }
  if (estado === 'PAUSADO') {
    const ultimo = Math.max(...tramos.map((t) => ms(t.fin ?? t.inicio)), ms(sub.iniciadoEn));
    if (ahora - ultimo > ALERTA_PAUSA_HORAS * 3600 * 1000) return 'En pausa hace más de un día: revisen si se les olvidó continuar o terminar';
  }
  return null;
}

/** 5400 -> "1 h 30 min"; 45 -> "45 s"; 600 -> "10 min". */
export function duracionCorta(segundos) {
  const s = Math.max(0, Math.floor(Number(segundos) || 0));
  if (s < 60) return `${s} s`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}
