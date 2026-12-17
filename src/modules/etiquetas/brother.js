// Imprime las etiquetas de los rollos directo en la Brother QL-800 conectada a este computador
// (el servidor), sin pasar por la ventana de impresión del navegador. Lo usa la cola de
// solicitudes (cola.js), que va imprimiendo lo que se pide desde cualquier equipo.
import { execFile, spawn } from 'node:child_process';
import readline from 'node:readline';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { barrasPatron } from '@/lib/barras';
import { qrBmp, barrasBmp } from './mapa-bits';
import { codigoQrRollo, codigoQrSinOc } from '@/lib/reglas';

const IMPRESORA = process.env.IMPRESORA_ETIQUETAS || 'Brother QL-800';
const SCRIPT = path.join(process.cwd(), 'scripts', 'imprimir-brother.ps1');
const MAXIMO = 300;

export const IMPRESORA_ETIQUETAS = IMPRESORA;

const texto = (v, largo = 120) => (typeof v === 'string' ? v.slice(0, largo) : '');

/** Del ID impreso (R-00340 o SOC-00012) saca el contenido del QR; null si no es un ID de rollo. */
function qrDeCodigo(codigo) {
  const m = /^(R|SOC)-(\d{1,9})$/.exec(codigo);
  if (!m) return null;
  return m[1] === 'R' ? codigoQrRollo(Number(m[2])) : codigoQrSinOc(Number(m[2]));
}

/** Revisa las etiquetas que llegan de la pantalla y deja solo lo que se imprime. Lanza error si no sirven. */
export function validarEtiquetas(etiquetas) {
  if (!Array.isArray(etiquetas) || etiquetas.length === 0) throw new Error('No hay etiquetas para imprimir.');
  if (etiquetas.length > MAXIMO) throw new Error(`Máximo ${MAXIMO} etiquetas por vez.`);
  return etiquetas.map((e) => {
    const codigo = texto(e?.codigo, 20);
    if (!qrDeCodigo(codigo)) throw new Error('Etiqueta no válida.');
    return {
      codigo,
      tipo: texto(e.tipo),
      color: texto(e.color),
      lineas: (Array.isArray(e.lineas) ? e.lineas : []).slice(0, 8).map((l) => texto(l)),
    };
  });
}

/**
 * Manda las etiquetas a la Brother conectada a este computador.
 * Devuelve { ok, motivo, detalle, cantidad }: si la Brother no pudo (sin papel, desconectada...),
 * ok es false y motivo dice por qué, en palabras sencillas para quien pidió la impresión.
 */
export async function imprimirEnBrother(etiquetas) {
  const t0 = Date.now();
  // El QR y las barras van ya dibujados como imagen: el script solo los pega (mucho más rápido).
  const lista = validarEtiquetas(etiquetas).map((e) => {
    const barras = barrasBmp(barrasPatron(e.codigo));
    return { ...e, qrBmp: qrBmp(qrDeCodigo(e.codigo)), barrasBmp: barras.bmp, barrasModulos: barras.modulos };
  });
  const msPreparar = Date.now() - t0;

  // De a un pedido a la vez: así cada trabajo se sigue en la cola sin mezclarse con otro.
  const turno = cola.then(() => mandarALaBrother(lista, msPreparar));
  cola = turno.catch(() => {});
  return turno;
}

const SIN_DETALLE = 'Se ha detectado un error sin detalle: revisa el papel, el cable, etc.';
const LIMITE = 20 * 60 * 1000; // ms que puede tardar un trabajo (300 stickers con margen)
let cola = Promise.resolve();

// PowerShell que se queda abierto recibiendo trabajos (modo -Servidor del script): así no se
// pierden 2 a 4 segundos abriéndolo y cargando el dibujo de Windows en cada solicitud.
let trabajador = null;

function abrirTrabajador() {
  const proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT, '-Servidor'], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const t = { proc, listo: null, errores: '' };
  readline.createInterface({ input: proc.stdout }).on('line', (linea) => {
    if (linea.trim() === 'LISTO' && t.listo) {
      const fin = t.listo;
      t.listo = null;
      fin.resolve(null);
    }
  });
  proc.stdin.on('error', () => {}); // si se cerró, lo avisa 'exit'
  proc.stderr.on('data', (d) => {
    t.errores = (t.errores + d).slice(-4000);
  });
  const caido = (motivo) => {
    if (trabajador === t) trabajador = null;
    if (t.listo) {
      const fin = t.listo;
      t.listo = null;
      fin.resolve(t.errores.trim() || motivo);
    }
  };
  proc.on('exit', (c) => caido(`El programa de impresión se cerró (código ${c}).`));
  proc.on('error', (e) => caido(e?.message || 'No se pudo abrir PowerShell.'));
  return t;
}

/** Manda un trabajo al PowerShell abierto. Devuelve null si terminó, o el texto del error. */
function enTrabajador(archivo, resultado) {
  trabajador ??= abrirTrabajador();
  const t = trabajador;
  t.errores = '';
  return new Promise((resolve) => {
    const reloj = setTimeout(() => {
      t.proc.kill();
      resolve('El trabajo de impresión tardó demasiado.');
    }, LIMITE);
    t.listo = {
      resolve: (error) => {
        clearTimeout(reloj);
        resolve(error);
      },
    };
    t.proc.stdin.write(`${archivo}\t${resultado}\n`);
  });
}

/** Si el PowerShell abierto falla, se corre el script una sola vez como antes. */
function unaVez(archivo, resultado) {
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT, archivo, resultado],
      { windowsHide: true, timeout: LIMITE },
      (error, _salida, errores) => resolve(error ? (errores || error.message || '').trim() : null),
    );
  });
}

async function leerResultado(resultado) {
  try {
    return JSON.parse((await readFile(resultado, 'utf8')).replace(/^\uFEFF/, ''));
  } catch {
    return null; // el script no alcanzó a dejar resultado
  }
}

/** Corre el script de impresión y devuelve lo que dejó: { ok, motivo, detalle, cantidad, tiempos }. */
async function mandarALaBrother(lista, msPreparar = 0) {
  const carpeta = await mkdtemp(path.join(os.tmpdir(), 'nb-etiquetas-'));
  const archivo = path.join(carpeta, 'etiquetas.json');
  const resultado = path.join(carpeta, 'resultado.json');
  try {
    await writeFile(archivo, JSON.stringify({ impresora: IMPRESORA, etiquetas: lista }), 'utf8');
    let errorScript = await enTrabajador(archivo, resultado);
    let r = await leerResultado(resultado);
    if (!r) {
      // El PowerShell abierto no respondió: se intenta de la forma de siempre.
      console.error('[brother] el programa de impresión abierto falló, se intenta de nuevo:', errorScript);
      errorScript = await unaVez(archivo, resultado);
      r = await leerResultado(resultado);
    }
    if (!r) r = { ok: false, motivo: SIN_DETALLE, detalle: errorScript || 'El script de impresión no devolvió resultado.' };
    if (!r.ok) console.error('[brother] no se pudo imprimir:', r.motivo, '|', r.detalle);
    return {
      ok: Boolean(r.ok),
      motivo: r.ok ? null : r.motivo || SIN_DETALLE,
      detalle: r.ok ? null : r.detalle || errorScript || null,
      cantidad: lista.length,
      tiempos: { preparar: msPreparar, revisar: r.msRevisar ?? null, enviar: r.msEnviar ?? null, imprimir: r.msImprimir ?? null },
    };
  } finally {
    await rm(carpeta, { recursive: true, force: true });
  }
}
