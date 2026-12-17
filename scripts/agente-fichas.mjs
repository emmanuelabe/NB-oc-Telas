// Agente de fichas técnicas: corre en un PC de la oficina (Windows 10/11) que llega por la red a la
// carpeta FICHAS de Trazos3, donde Diseño guarda cada OP en Excel ("OP(REFERENCIA).xls"). Cada pocos
// segundos mira qué archivos son nuevos o cambiaron y los pasa a la base:
//   - OP nueva → orden de trabajo PENDIENTE (le aparece a Cortes)
//   - OP que Diseño modificó → se actualiza si sigue pendiente; si ya está en corte, solo se avisa
//
//   npm run fichas:historico   → carga inicial de una sola vez: todas las OP que ya hay quedan HISTORICAS
//                                (se buscan e imprimen, pero no salen en pendientes)
//   npm run fichas:agente      → lo corre en esta ventana (para probar)
//   npm run fichas:instalar    → lo deja arrancando solo y oculto con Windows
//   npm run fichas:probar -- "C:\ruta\a\11978(60891).xls"   → muestra lo que lee de un archivo, sin guardar nada
//
// En el .env de la carpeta del proyecto:
//   FICHAS_CARPETA=\\Trazos3\FICHAS      (la carpeta compartida; este PC debe tener guardado el usuario
//                                        Trazos3\lectorot en el Administrador de credenciales de Windows)
//   FICHAS_BASES=DATABASE_URL           (opcional: bases a llenar, separadas por coma; como IMPRESION_BASES)
//   FICHAS_CADA=60                      (opcional: segundos entre revisiones)
// Debe correr en un solo PC a la vez.
import * as modulo from 'node:module';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(RAIZ, 'src');

// El código de la app usa "@/…" y rutas sin ".js" (así lo resuelve Next): aquí se hace lo mismo.
function archivoDe(base) {
  for (const f of [base, `${base}.js`, path.join(base, 'index.js')]) {
    if (fs.existsSync(f) && fs.statSync(f).isFile()) return f;
  }
  return null;
}
if (typeof modulo.registerHooks !== 'function') {
  console.error(`El agente de fichas necesita Node 22.15 o más nuevo (este PC tiene ${process.version}).`);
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
const { leerFichaExcel, opDelNombre } = await import('@/lib/ficha-excel');

const args = process.argv.slice(2);
const hora = () => new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota', hour12: false });
const log = (...x) => console.log(`[${hora()}]`, ...x);

// ── Modo prueba: leer uno o varios archivos y mostrar lo que sale, sin tocar la base ──
if (args[0] === '--probar') {
  const archivos = args.slice(1);
  if (!archivos.length) {
    console.error('Uso: npm run fichas:probar -- "C:\\ruta\\11978(60891).xls" [otro.xls …]');
    process.exit(1);
  }
  for (const a of archivos) {
    const r = leerFichaExcel(await fsp.readFile(a), path.basename(a));
    console.log(`\n═══ ${path.basename(a)} ═══`);
    console.log(JSON.stringify(r, null, 2));
  }
  process.exit(0);
}

const HISTORICO = args.includes('--historico');
const CARPETA = process.env.FICHAS_CARPETA || '\\\\Trazos3\\FICHAS';
const CADA = Math.max(15, Number(process.env.FICHAS_CADA) || 60) * 1000;
const PUERTO_UNICO = 47632; // evita que corran dos agentes de fichas en el mismo PC

const { PrismaClient } = await import('@prisma/client');
const { importarFicha, importadosDeLaCarpeta } = await import('@/modules/ordenes-trabajo/importar');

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
  const lista = (process.env.FICHAS_BASES || 'DATABASE_URL').split(',').map((s) => s.trim()).filter(Boolean);
  const vistas = new Set();
  const bases = [];
  for (const entrada of lista) {
    const url = /^[A-Z][A-Z0-9_]*$/.test(entrada) ? process.env[entrada] : entrada;
    if (!url) {
      log(`⚠ ${entrada} no está en el .env: no se llena.`);
      continue;
    }
    if (vistas.has(url)) continue;
    vistas.add(url);
    bases.push({ nombre: nombreDe(entrada, url), db: new PrismaClient({ datasourceUrl: url }), conocidos: null, error: null });
  }
  return bases;
}

function unaSolaVez() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once('error', () => resolve(false));
    s.listen(PUERTO_UNICO, '127.0.0.1', () => resolve(true));
  });
}

if (!(await unaSolaVez())) {
  log('Ya hay un agente de fichas corriendo en este PC: este se cierra.');
  process.exit(0);
}

const bases = leerBases();
if (!bases.length) {
  log('No hay ninguna base para llenar (revisa FICHAS_BASES en el .env).');
  process.exit(1);
}

/** Archivos de OP de la carpeta (solo la raíz: MOLDERIA y lo demás no son fichas). */
async function archivosDeLaCarpeta() {
  const entradas = await fsp.readdir(CARPETA, { withFileTypes: true });
  const lista = [];
  for (const e of entradas) {
    if (!e.isFile() || !opDelNombre(e.name)) continue; // ej. "PRODUCCION JULIO 2026.xlsx" no es una OP
    try {
      const st = await fsp.stat(path.join(CARPETA, e.name));
      lista.push({ archivo: e.name, modificado: st.mtime });
    } catch {
      /* se borró o se está guardando justo ahora: en la siguiente vuelta */
    }
  }
  return lista;
}

const sha1 = (buf) => crypto.createHash('sha1').update(buf).digest('hex');

let primeraVez = true;
let trabajando = false;
async function revisar() {
  if (trabajando) return;
  trabajando = true;
  const inicio = Date.now();
  try {
    let archivos;
    try {
      archivos = await archivosDeLaCarpeta();
    } catch (e) {
      log(`No se pudo abrir ${CARPETA}: ${e?.code || ''} ${e?.message || e}. ¿Está prendido Trazos3 y guardado el usuario lectorot en este PC?`);
      return;
    }
    for (const b of bases) {
      try {
        if (!b.conocidos) {
          b.conocidos = await importadosDeLaCarpeta(b.db);
          // Sin carga inicial, todas las OP viejas quedarían pendientes: se pide hacerla primero.
          if (!HISTORICO && b.conocidos.size === 0 && archivos.length > 50) {
            log(`${b.nombre}: no tiene ninguna OP de la carpeta. Primero corre "npm run fichas:historico" (carga inicial). No se importó nada.`);
            b.conocidos = null;
            continue;
          }
        }
        const cambiados = archivos.filter((a) => {
          const c = b.conocidos.get(a.archivo);
          return !c || c.modificado !== a.modificado.getTime();
        });
        if (!cambiados.length) {
          if (b.error) log(`${b.nombre}: conexión recuperada.`);
          b.error = null;
          continue;
        }
        if (primeraVez || cambiados.length > 5) log(`${b.nombre}: ${cambiados.length} archivo(s) nuevos o cambiados…`);
        const cuenta = { nueva: 0, actualizada: 0, igual: 0, avisada: 0, error: 0 };
        for (const a of cambiados) {
          let buf;
          try {
            buf = await fsp.readFile(path.join(CARPETA, a.archivo));
          } catch (e) {
            // Abierto en Excel o guardándose: se intenta en la siguiente vuelta.
            if (!HISTORICO) log(`${a.archivo}: no se pudo leer ahora (${e?.code || e?.message}); se reintenta.`);
            continue;
          }
          const hash = sha1(buf);
          let r;
          try {
            r = await importarFicha(b.db, { archivo: a.archivo, modificado: a.modificado, hash, leido: leerFichaExcel(buf, a.archivo), historico: HISTORICO });
          } catch (e) {
            r = { accion: 'error', error: String(e?.message || e).split('\n').filter(Boolean).pop() };
          }
          cuenta[r.accion] = (cuenta[r.accion] ?? 0) + 1;
          // Los errores se recuerdan con su fecha para no repetirlos cada vuelta (se reintenta si el archivo cambia).
          b.conocidos.set(a.archivo, { modificado: a.modificado.getTime(), hash });
          if (r.accion === 'error') log(`${a.archivo}: ERROR · ${r.error}`);
          else if (!HISTORICO && r.accion !== 'igual') {
            const que = { nueva: 'nueva OP → pendiente para Cortes', actualizada: `actualizada (${r.estado.toLowerCase()})`, avisada: `Diseño la cambió pero ya está ${r.estado === 'EN_PROCESO' ? 'en proceso' : 'finalizada'}: solo se avisa` };
            log(`${a.archivo}: ${que[r.accion]}`);
          }
          const hechos = Object.values(cuenta).reduce((x, y) => x + y, 0);
          if (cambiados.length > 50 && hechos % 250 === 0) log(`  … ${hechos} de ${cambiados.length}`);
        }
        if (HISTORICO || cambiados.length > 5) {
          log(`${b.nombre}: listo en ${((Date.now() - inicio) / 1000).toFixed(0)} s · nuevas ${cuenta.nueva} · actualizadas ${cuenta.actualizada} · sin cambios ${cuenta.igual} · avisadas ${cuenta.avisada} · con error ${cuenta.error}`);
        }
        b.error = null;
      } catch (e) {
        const msg = String(e?.message || e).split('\n').filter(Boolean).pop();
        if (b.error !== msg) log(`${b.nombre}: no se pudo revisar: ${msg}`);
        b.error = msg;
        b.conocidos = null; // se vuelve a leer de la base en la siguiente vuelta
      }
    }
  } finally {
    primeraVez = false;
    trabajando = false;
  }
}

log(`Agente de fichas ${HISTORICO ? '(CARGA INICIAL: todo queda como histórica)' : 'listo'} · carpeta: ${CARPETA} · bases: ${bases.map((b) => b.nombre).join(', ')}`);
await revisar();

const cerrar = async () => {
  log('Agente de fichas detenido.');
  await Promise.allSettled(bases.map((b) => b.db.$disconnect()));
  process.exit(0);
};
if (HISTORICO) {
  log('Carga inicial terminada. Ahora deja corriendo "npm run fichas:instalar" para que las OP nuevas lleguen solas.');
  await cerrar();
}
setInterval(revisar, CADA);
process.on('SIGINT', cerrar);
process.on('SIGTERM', cerrar);
