// Imprime las etiquetas de los rollos directo en la Brother QL-800 conectada a este computador
// (el servidor), sin pasar por la ventana de impresión del navegador.
import { execFile } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import QRCode from 'qrcode';
import { barrasPatron } from '@/lib/barras';
import { codigoQrRollo, codigoQrSinOc } from '@/lib/reglas';

const IMPRESORA = process.env.IMPRESORA_ETIQUETAS || 'Brother QL-800';
const SCRIPT = path.join(process.cwd(), 'scripts', 'imprimir-brother.ps1');
const MAXIMO = 300;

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

/** Recibe las etiquetas tal como se ven en pantalla y las manda a la impresora. Devuelve cuántas. */
export async function imprimirEnBrother(etiquetas) {
  if (!Array.isArray(etiquetas) || etiquetas.length === 0) throw new Error('No hay etiquetas para imprimir.');
  if (etiquetas.length > MAXIMO) throw new Error(`Máximo ${MAXIMO} etiquetas por vez.`);
  const lista = etiquetas.map((e) => {
    const codigo = texto(e?.codigo, 20);
    const qr = qrDeCodigo(codigo);
    if (!qr) throw new Error('Etiqueta no válida.');
    return {
      codigo,
      tipo: texto(e.tipo),
      color: texto(e.color),
      lineas: (Array.isArray(e.lineas) ? e.lineas : []).slice(0, 8).map((l) => texto(l)),
      qr: qrFilas(qr),
      barras: barrasPatron(codigo),
    };
  });

  const carpeta = await mkdtemp(path.join(os.tmpdir(), 'nb-etiquetas-'));
  const archivo = path.join(carpeta, 'etiquetas.json');
  try {
    await writeFile(archivo, JSON.stringify({ impresora: IMPRESORA, etiquetas: lista }), 'utf8');
    await new Promise((resolve, reject) => {
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT, archivo],
        { windowsHide: true, timeout: 120000 },
        (error, _salida, errores) => {
          if (error) {
            console.error('[brother] no se pudo imprimir:', errores || error.message);
            reject(new Error('No se pudo imprimir en la Brother. Revisa que esté encendida y conectada.'));
          } else resolve();
        },
      );
    });
  } finally {
    await rm(carpeta, { recursive: true, force: true });
  }
  return lista.length;
}
