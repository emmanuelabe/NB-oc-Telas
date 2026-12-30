// Límite de intentos de contraseña en el ingreso, para que nadie pueda adivinarla probando muchas.
// Se lleva en la memoria del servidor: si se reinicia, la cuenta empieza de cero.
// - 5 claves malas del mismo correo desde el mismo equipo o red: espera 5 minutos.
// - 20 claves malas del mismo correo desde cualquier parte: espera 5 minutos para todos.
export const MAX_INTENTOS = 5;
const MAX_POR_CORREO = 20;
export const ESPERA_MIN = 5;
const ESPERA_MS = ESPERA_MIN * 60 * 1000;
const MAX_GUARDADOS = 5000;

// Compartido entre recargas del código en desarrollo. clave -> { fallos, hasta }
const intentos = (globalThis.__intentosLogin ??= new Map());

const claves = (email, ip) => [
  { clave: `${email}|${ip}`, max: MAX_INTENTOS },
  { clave: email, max: MAX_POR_CORREO },
];

function vigente(clave, ahora) {
  const x = intentos.get(clave);
  if (x && x.hasta <= ahora) {
    intentos.delete(clave);
    return null;
  }
  return x ?? null;
}

function limpiar(ahora) {
  for (const [k, x] of intentos) if (x.hasta <= ahora) intentos.delete(k);
  // Si aun así hay demasiados, salen los más viejos.
  for (const k of intentos.keys()) {
    if (intentos.size < MAX_GUARDADOS) break;
    intentos.delete(k);
  }
}

/**
 * Antes de revisar la contraseña: cuenta el intento (así varios a la vez no se saltan el límite).
 * -> { espera: minutos } si debe esperar, o { quedan: intentos que quedan si esta también es mala }.
 */
export function contarIntento(email, ip, ahora = Date.now()) {
  const lista = claves(email, ip).map((c) => ({ ...c, x: vigente(c.clave, ahora) }));
  const bloqueado = lista.filter((c) => c.x && c.x.fallos >= c.max);
  if (bloqueado.length) return { espera: Math.ceil((Math.max(...bloqueado.map((c) => c.x.hasta)) - ahora) / 60_000) };
  if (intentos.size >= MAX_GUARDADOS) limpiar(ahora);
  // La espera se cuenta desde el último intento malo.
  for (const c of lista) intentos.set(c.clave, { fallos: (c.x?.fallos ?? 0) + 1, hasta: ahora + ESPERA_MS });
  return { quedan: Math.max(0, Math.min(...lista.map((c) => c.max - (c.x?.fallos ?? 0) - 1))) };
}

/** Entró bien, o el administrador le dio otra contraseña: se borra la cuenta de ese correo. */
export function olvidarIntentos(email) {
  for (const k of intentos.keys()) if (k === email || k.startsWith(`${email}|`)) intentos.delete(k);
}
