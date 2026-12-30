// Confección: tejidos, descansos y cálculo de minutos. Se usa en el servidor y en el navegador (no
// habla con la base de datos).
//
// Cómo se cuentan los minutos de una sesión (unas personas haciendo un proceso, de una hora a otra):
// - Minutos del proceso = de la hora de inicio a la de fin, menos lo que caiga en desayuno y almuerzo.
// - Minutos-persona = minutos del proceso × personas. Es lo que se paga, y con lo que se calcula el costo.

export const TEJIDOS = { PLANO: 'Tejido plano', PUNTO: 'Tejido de punto' };
export const ESTADOS_CONFECCION = { POR_INICIAR: 'Por iniciar', EN_PROCESO: 'En proceso', TERMINADA: 'Terminada' };

/** Filas de la hoja de costos donde puede ir el tiempo de un proceso de Confección. */
export const FILAS_COSTO = { CONFECCION: 'Confección', TERMINACION: 'Terminación', PLANCHA: 'Plancha', LAVANDERIA: 'Lavandería' };

/** Descansos de todos los días, en hora de Colombia: no cuentan como tiempo trabajado. */
export const DESCANSOS = [
  { nombre: 'Desayuno', desde: '09:00', hasta: '09:20' },
  { nombre: 'Almuerzo', desde: '13:00', hasta: '13:30' },
];
export const TEXTO_DESCANSOS = 'el desayuno (9:00 a 9:20) y el almuerzo (1:00 a 1:30)';

export const MAX_PERSONAS = 200;
const OFFSET_MS = -5 * 3600 * 1000; // Colombia, sin horario de verano
const MIN = 60 * 1000;
const DIA = 24 * 3600 * 1000;

const ms = (v) => (v instanceof Date ? v.getTime() : new Date(v).getTime());
const aMinutos = (hora) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));

/** Día en Colombia, "AAAA-MM-DD". */
export const diaDe = (fecha) => new Date(ms(fecha) + OFFSET_MS).toISOString().slice(0, 10);
/** Hora en Colombia para un campo de hora, "HH:MM". */
export const horaDe = (fecha) => (fecha ? new Date(ms(fecha) + OFFSET_MS).toISOString().slice(11, 16) : '');
/** Día y hora de Colombia -> fecha real. */
export const aFecha = (dia, hora) => new Date(`${dia}T${hora}:00.000-05:00`);
/** La fecha sin segundos: todo se cuenta por minutos completos. */
export const alMinuto = (fecha) => new Date(Math.floor(ms(fecha) / MIN) * MIN);

const formatoHora = new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', hour: 'numeric', minute: '2-digit', hour12: true });
/** "7:05 a. m." */
export const horaTexto = (fecha) => (fecha ? formatoHora.format(new Date(fecha)) : '');
/** "AAAA-MM-DD" -> "DD/MM/AAAA" */
export const diaTexto = (dia) => (dia ? dia.split('-').reverse().join('/') : '');

/** ¿Es una sesión que se quedó abierta de un día anterior? (nadie anotó a qué hora terminó) */
export const quedoAbierta = (s, ahora = Date.now()) => !s.fin && diaDe(s.inicio) !== diaDe(ahora);

/**
 * Minutos de una sesión: { reloj, descanso, minutos, persona }. Si sigue en curso cuenta hasta `ahora`;
 * si quedó abierta de otro día no se sabe cuándo terminó, así que cuenta 0 hasta que la completen.
 */
export function minutosSesion(s, ahora = Date.now()) {
  const inicio = ms(s.inicio);
  const fin = s.fin ? ms(s.fin) : quedoAbierta(s, ahora) ? inicio : Math.floor(ahora / MIN) * MIN;
  if (!(fin > inicio)) return { reloj: 0, descanso: 0, minutos: 0, persona: 0 };
  const medianoche = Math.floor((inicio + OFFSET_MS) / DIA) * DIA - OFFSET_MS;
  const descanso = DESCANSOS.reduce((t, d) => {
    const a = Math.max(inicio, medianoche + aMinutos(d.desde) * MIN);
    const b = Math.min(fin, medianoche + aMinutos(d.hasta) * MIN);
    return t + Math.max(0, b - a);
  }, 0);
  const reloj = Math.round((fin - inicio) / MIN);
  const quitar = Math.round(descanso / MIN);
  return { reloj, descanso: quitar, minutos: reloj - quitar, persona: (reloj - quitar) * s.personas };
}

/**
 * Totales de una referencia: { minutos, persona, porProceso: [{ id, nombre, filaCosto, sesiones, minutos, persona }],
 * porFila: { CONFECCION: minutos-persona, … }, sesiones, abiertas, primera, ultima, maxPersonas }.
 */
export function resumenConfeccion(sesiones = [], ahora = Date.now()) {
  const procesos = new Map();
  const r = { minutos: 0, persona: 0, porFila: {}, sesiones: sesiones.length, abiertas: 0, primera: null, ultima: null, maxPersonas: 0 };
  for (const s of sesiones) {
    const m = minutosSesion(s, ahora);
    const p = procesos.get(s.proceso.id) ?? { ...s.proceso, sesiones: 0, minutos: 0, persona: 0 };
    p.sesiones += 1;
    p.minutos += m.minutos;
    p.persona += m.persona;
    procesos.set(s.proceso.id, p);
    r.minutos += m.minutos;
    r.persona += m.persona;
    r.porFila[s.proceso.filaCosto] = (r.porFila[s.proceso.filaCosto] ?? 0) + m.persona;
    r.maxPersonas = Math.max(r.maxPersonas, s.personas);
    if (!s.fin) r.abiertas += 1;
    if (!r.primera || ms(s.inicio) < ms(r.primera)) r.primera = s.inicio;
    if (s.fin && (!r.ultima || ms(s.fin) > ms(r.ultima))) r.ultima = s.fin;
  }
  return { ...r, porProceso: [...procesos.values()].sort((a, b) => a.id - b.id) };
}

const entero = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 });
/** 95 -> "95 min" */
export const textoMinutos = (n) => `${entero.format(n)} min`;
/** 95 -> "1 h 35 min"; 40 -> "" (ya se lee bien en minutos) */
export function enHoras(n) {
  if (n < 60) return '';
  const h = Math.floor(n / 60);
  return n % 60 ? `${entero.format(h)} h ${n % 60} min` : `${entero.format(h)} h`;
}
/** Minutos-persona por prenda, o null si no se sabe cuántas prendas son. */
export const porPrenda = (persona, unidades) => (unidades > 0 && persona > 0 ? persona / unidades : null);
export const textoPorPrenda = (n) => (n === null ? '—' : `${decimal.format(n)} min`);
