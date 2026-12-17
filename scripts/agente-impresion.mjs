// Agente de impresión de etiquetas: corre en el PC que tiene la Brother QL-800 por USB.
// Atiende las solicitudes pendientes de una o varias bases de datos (las que se piden desde
// cualquier celular o PC) y las imprime en orden de llegada, sin depender de que la app esté
// prendida en este computador. La base le avisa al instante cuando llega una solicitud
// (LISTEN/NOTIFY, canal "impresion_etiquetas"); además revisa cada pocos segundos por si el aviso
// se pierde. Las que llegan juntas salen en un solo trabajo de la Brother.
//
//   npm run impresion:agente                   → lo corre en esta ventana (para probar)
//   npm run impresion:instalar                 → lo deja arrancando solo y oculto con Windows
//
// En el .env de la carpeta del proyecto:
//   IMPRESION_BASES=DATABASE_URL,RAILWAY_DATABASE_URL
//     Bases que vigila, separadas por coma: el nombre de una variable del .env o la dirección
//     postgresql://… completa. Si no está, vigila solo DATABASE_URL.
//   IMPRESORA_ETIQUETAS=Brother QL-800         (opcional, el nombre de la impresora en Windows)
//   IMPRESION_SIMULAR=1                        (solo para probar sin impresora: no imprime nada)
// Donde corra este agente, la app debe tener COLA_IMPRESION=apagada en su .env, para que no
// haya dos programas atendiendo la misma cola.
import * as modulo from 'node:module';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(RAIZ, 'src');
process.chdir(RAIZ); // brother.js busca scripts/imprimir-brother.ps1 desde aquí

// El código de la app usa "@/…" y rutas sin ".js" (así lo resuelve Next): aquí se hace lo mismo.
function archivoDe(base) {
  for (const f of [base, `${base}.js`, path.join(base, 'index.js')]) {
    if (fs.existsSync(f) && fs.statSync(f).isFile()) return f;
  }
  return null;
}
if (typeof modulo.registerHooks !== 'function') {
  console.error(`El agente de impresión necesita Node 22.15 o más nuevo (este PC tiene ${process.version}).`);
  process.exit(1);
}
modulo.registerHooks({
  resolve(especificador, contexto, siguiente) {
    let base = null;
    if (especificador.startsWith('@/')) base = path.join(SRC, especificador.slice(2));
    else if (/^\.\.?\//.test(especificador) && contexto.parentURL?.startsWith('file:')) {
      const padre = fileURLToPath(contexto.parentURL);
      if (padre.startsWith(SRC)) base = path.resolve(path.dirname(padre), especificador);
    }
    const archivo = base && archivoDe(base);
    if (archivo) return { url: pathToFileURL(archivo).href, shortCircuit: true, format: 'module' };
    return siguiente(especificador, contexto);
  },
});

if (fs.existsSync(path.join(RAIZ, '.env'))) process.loadEnvFile(path.join(RAIZ, '.env'));
const { PrismaClient } = await import('@prisma/client');
const { imprimirEnBrother, IMPRESORA_ETIQUETAS } = await import('@/modules/etiquetas/brother');
const { marcarInterrumpidas, procesarPendientes } = await import('@/modules/etiquetas/procesar');
const { default: pg } = await import('pg');

const CADA = 2000; // ms entre revisiones de respaldo (lo normal es el aviso instantáneo de la base)
const CANAL = 'impresion_etiquetas';
const PUERTO_UNICO = 47631; // evita que corran dos agentes en el mismo PC
const SIMULAR = process.env.IMPRESION_SIMULAR === '1';

const hora = () => new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota', hour12: false });
const log = (...x) => console.log(`[${hora()}]`, ...x);

/** Nombre para el registro: la variable o "servidor/base", nunca la contraseña. */
function nombreDe(entrada, url) {
  if (/^[A-Z][A-Z0-9_]*$/.test(entrada)) return entrada;
  try {
    const u = new URL(url);
    return `${u.hostname}/${u.pathname.replace(/^\//, '')}`;
  } catch {
    return 'base sin nombre';
  }
}

function leerBases() {
  const lista = (process.env.IMPRESION_BASES || 'DATABASE_URL').split(',').map((s) => s.trim()).filter(Boolean);
  const vistas = new Set();
  const bases = [];
  for (const entrada of lista) {
    const url = /^[A-Z][A-Z0-9_]*$/.test(entrada) ? process.env[entrada] : entrada;
    if (!url) {
      log(`⚠ ${entrada} no está en el .env: no se vigila.`);
      continue;
    }
    if (vistas.has(url)) continue;
    vistas.add(url);
    bases.push({ nombre: nombreDe(entrada, url), url, db: new PrismaClient({ datasourceUrl: url }), error: null, aviso: null });
  }
  return bases;
}

async function imprimirSimulado(etiquetas) {
  await new Promise((r) => setTimeout(r, 300));
  return { ok: true, cantidad: Array.isArray(etiquetas) ? etiquetas.length : 0 };
}

function unaSolaVez() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once('error', () => resolve(false));
    s.listen(PUERTO_UNICO, '127.0.0.1', () => resolve(true));
  });
}

if (!(await unaSolaVez())) {
  log('Ya hay un agente de impresión corriendo en este PC: este se cierra.');
  process.exit(0);
}

const bases = leerBases();
if (!bases.length) {
  log('No hay ninguna base para vigilar (revisa IMPRESION_BASES en el .env).');
  process.exit(1);
}
const imprimir = SIMULAR ? imprimirSimulado : imprimirEnBrother;
log(`Agente de impresión listo · impresora: ${SIMULAR ? 'SIMULADA (no imprime)' : IMPRESORA_ETIQUETAS} · bases: ${bases.map((b) => b.nombre).join(', ')}`);

for (const b of bases) {
  try {
    const n = await marcarInterrumpidas(b.db);
    if (n) log(`${b.nombre}: ${n} solicitud(es) quedaron a medias y se marcaron con error.`);
  } catch {
    /* si la base no responde, el ciclo lo avisa */
  }
}

const seg = (ms) => (ms === null || ms === undefined ? '–' : `${(ms / 1000).toFixed(1)} s`);

/** Registro de cada trabajo con sus tiempos, para medir cuánto tarda cada parte. */
const registrar = (nombre) => ({ ids, cantidad, ok, motivo, tiempos: t = {}, ms }) =>
  log(
    `${nombre}: solicitud${ids.length === 1 ? '' : 'es'} #${ids.join(', #')} · ${cantidad} sticker${cantidad === 1 ? '' : 's'} · ` +
      `${ok ? 'impresa' : `ERROR: ${motivo}`} · total ${seg(ms)} ` +
      `(preparar ${seg(t.preparar)}, revisar Brother ${seg(t.revisar)}, enviar a Windows ${seg(t.enviar)}, imprimir ${seg(t.imprimir)})`,
  );

let trabajando = false;
let otraVez = false;
async function revisar() {
  if (trabajando) {
    otraVez = true; // llegó un aviso mientras imprimía: se vuelve a mirar al terminar
    return;
  }
  trabajando = true;
  try {
    do {
      otraVez = false;
      for (const b of bases) {
        try {
          await procesarPendientes(b.db, imprimir, registrar(b.nombre));
          if (b.error) log(`${b.nombre}: conexión recuperada.`);
          b.error = null;
        } catch (e) {
          const msg = String(e?.message || e).split('\n').filter(Boolean).pop();
          if (b.error !== msg) log(`${b.nombre}: no se pudo revisar la cola: ${msg}`);
          b.error = msg;
        }
      }
    } while (otraVez);
  } finally {
    trabajando = false;
  }
}

/** Se queda escuchando los avisos de la base; si se cae la conexión, se vuelve a conectar sola. */
async function escuchar(b) {
  const cliente = new pg.Client({ connectionString: b.url, keepAlive: true });
  let reconectando = false;
  const reconectar = (e) => {
    if (reconectando) return;
    reconectando = true;
    if (b.aviso !== false) log(`${b.nombre}: sin aviso instantáneo (${String(e?.message || e)}); se revisa cada ${CADA / 1000} s y se reintenta.`);
    b.aviso = false;
    cliente.end().catch(() => {});
    setTimeout(() => escuchar(b), 10000);
  };
  cliente.on('error', reconectar);
  cliente.on('end', () => reconectar('conexión cerrada'));
  cliente.on('notification', () => revisar());
  try {
    await cliente.connect();
    await cliente.query(`LISTEN ${CANAL}`);
    if (b.aviso !== true) log(`${b.nombre}: aviso instantáneo activo.`);
    b.aviso = true;
    revisar(); // por si llegó algo mientras se conectaba
  } catch (e) {
    reconectar(e);
  }
}

for (const b of bases) escuchar(b);
setInterval(revisar, CADA);
revisar();

const cerrar = async () => {
  log('Agente de impresión detenido.');
  await Promise.allSettled(bases.map((b) => b.db.$disconnect()));
  process.exit(0);
};
process.on('SIGINT', cerrar);
process.on('SIGTERM', cerrar);
