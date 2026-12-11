// Jornada de la sala de corte, en hora de Colombia (UTC−5, sin horario de verano): entran a las
// 6:00 a. m. y salen máximo a las 6:00 p. m. A la hora de salida, los tiempos que sigan corriendo se
// pausan solos para no contar la noche, y después de esa hora no se puede iniciar ningún tiempo.
// La hora de salida se cambia en el .env con JORNADA_SALIDA (ej. JORNADA_SALIDA="17:30").

const OFFSET_MS = -5 * 3600 * 1000; // Colombia
const SALIDA_DEFECTO = '18:00';
const DIA_MS = 24 * 3600 * 1000;

/** Minutos desde la medianoche de la hora de salida (18:00 -> 1080). */
export function minutosSalida() {
  const m = String(process.env.JORNADA_SALIDA ?? SALIDA_DEFECTO).trim().match(/^(\d{1,2}):(\d{2})$/);
  const h = m ? Number(m[1]) : 18;
  const min = m ? Number(m[2]) : 0;
  return h >= 0 && h < 24 && min >= 0 && min < 60 ? h * 60 + min : 18 * 60;
}

/** "6:00 p. m." para mostrar la hora de salida. */
export function textoSalida() {
  const total = minutosSalida();
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'a. m.' : 'p. m.'}`;
}

/** Hora de salida del día (en Colombia) del momento `t`, como fecha real. */
function salidaDelDia(t, salida = minutosSalida()) {
  const local = new Date(t).getTime() + OFFSET_MS; // la hora de Colombia leída como si fuera UTC
  const medianoche = Math.floor(local / DIA_MS) * DIA_MS;
  return new Date(medianoche + salida * 60 * 1000 - OFFSET_MS);
}

/** ¿Ya pasó la hora de salida de hoy? Desde esa hora no se inicia ningún tiempo. */
export function pasoLaSalida(ahora = new Date()) {
  return ahora.getTime() >= salidaDelDia(ahora).getTime();
}

/**
 * Hasta cuándo puede correr un tramo que empezó en `inicio` antes de pausarse solo: la hora de salida
 * de ese día. Si empezó después de la salida (no debería pasar), se cierra ahí mismo, sin contar.
 */
export function limiteTramo(inicio, salida = minutosSalida()) {
  const fin = salidaDelDia(inicio, salida);
  return new Date(inicio).getTime() < fin.getTime() ? fin : new Date(inicio);
}
