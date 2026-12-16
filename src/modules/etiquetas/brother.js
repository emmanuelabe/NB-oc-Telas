// Imprime las etiquetas de los rollos directo en la Brother QL-800 conectada a este computador
// (el servidor), sin pasar por la ventana de impresión del navegador. Lo usa la cola de
// solicitudes (cola.js), que va imprimiendo lo que se pide desde cualquier equipo.
import { execFile } from 'node:child_process';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import QRCode from 'qrcode';
import { barrasPatron } from '@/lib/barras';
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

/** Matriz del QR como filas de "0"/"1" (con 1 módulo de margen, igual que en pantalla). */
function qrFilas(contenido) {
  const { modules } = QRCode.create(contenido, { errorCorrectionLevel: 'M' });
  const n = modules.size;
  const filas = [];
  for (let y = 0; y < n; y++) {
    let fila = '';
    for (let x = 0; x < n; x++) fila += modules.get(y, x) ? '1' : '0';
    filas.push(fila);
  }
  return filas;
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
  const lista = validarEtiquetas(etiquetas).map((e) => ({ ...e, qr: qrFilas(qrDeCodigo(e.codigo)), barras: barrasPatron(e.codigo) }));

  // De a un pedido a la vez: así cada trabajo se sigue en la cola sin mezclarse con otro.
  const turno = cola.then(() => mandarALaBrother(lista));
  cola = turno.catch(() => {});
  return turno;
}

const SIN_DETALLE = 'Se ha detectado un error sin detalle: revisa el papel, el cable, etc.';
let cola = Promise.resolve();

/** Corre el script de impresión y devuelve lo que dejó: { ok, motivo, detalle, cantidad }. */
async function mandarALaBrother(lista) {
  const carpeta = await mkdtemp(path.join(os.tmpdir(), 'nb-etiquetas-'));
  const archivo = path.join(carpeta, 'etiquetas.json');
  const resultado = path.join(carpeta, 'resultado.json');
  try {
    await writeFile(archivo, JSON.stringify({ impresora: IMPRESORA, etiquetas: lista }), 'utf8');
    const errorScript = await new Promise((resolve) => {
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT, archivo, resultado],
        { windowsHide: true, timeout: 20 * 60 * 1000 },
        (error, _salida, errores) => resolve(error ? (errores || error.message || '').trim() : null),
      );
    });
    let r = null;
    try {
      r = JSON.parse((await readFile(resultado, 'utf8')).replace(/^\uFEFF/, ''));
    } catch {
      /* el script no alcanzó a dejar resultado */
    }
    if (!r) r = { ok: false, motivo: SIN_DETALLE, detalle: errorScript || 'El script de impresión no devolvió resultado.' };
    if (!r.ok) console.error('[brother] no se pudo imprimir:', r.motivo, '|', r.detalle);
    return { ok: Boolean(r.ok), motivo: r.ok ? null : r.motivo || SIN_DETALLE, detalle: r.ok ? null : r.detalle || errorScript || null, cantidad: lista.length };
  } finally {
    await rm(carpeta, { recursive: true, force: true });
  }
}

