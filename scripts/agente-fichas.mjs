// Agente de fichas técnicas: corre en un PC de la oficina (Windows 10/11) que llega por la red a la
// carpeta FICHAS de Trazos3, donde Diseño guarda cada OP en Excel ("OP(REFERENCIA).xls"). Cada pocos
// segundos mira qué archivos son nuevos o cambiaron y los pasa a la base:
//   - OP nueva → orden de trabajo PENDIENTE (le aparece a Cortes)
//   - OP que Diseño modificó → se actualiza sola (también en proceso, avisando a Corte); si ya está
//     finalizada, solo se avisa
//
//   npm run fichas:historico   → carga inicial de una sola vez: todas las OP que ya hay quedan HISTORICAS
//                                (se buscan e imprimen, pero no salen en pendientes)
//   npm run fichas:agente      → lo corre en esta ventana (para probar)
//   npm run fichas:instalar    → lo deja arrancando solo y oculto con Windows
//   npm run fichas:dibujos     → vuelve a leer todas las OP (sin cambiar su estado) para agregarles los dibujos
//   npm run fichas:probar -- "C:\ruta\a\11978(60891).xls"   → muestra lo que lee de un archivo, sin guardar nada
//
// En el .env de la carpeta del proyecto:
//   FICHAS_CARPETA=\\Trazos3\FICHAS      (la carpeta compartida; este PC debe tener guardado el usuario
//                                        Trazos3\lectorot en el Administrador de credenciales de Windows)
//   FICHAS_BASES=DATABASE_URL           (opcional: bases a llenar, separadas por coma; como IMPRESION_BASES)
//   FICHAS_CADA=60                      (opcional: segundos entre revisiones)
//   FICHAS_PARALELO=6                   (opcional: fichas que se procesan a la vez)
// Debe correr en un solo PC a la vez.
import * as modulo from 'node:module';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import os from 'node:os';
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
const { dibujosDeFicha, proporcionEnHoja } = await import('@/lib/ficha-dibujos');
const { default: XLSX } = await import('xlsx');

// ── Dibujos de la ficha (frente y espalda): se sacan del Excel y se pasan a PNG ──
const ANCHO_DIBUJO = 1000; // px del lado más largo
const TEMP = path.join(os.tmpdir(), 'nauty-fichas-dibujos');
const sha1 = (buf) => crypto.createHash('sha1').update(buf).digest('hex');
// Nombre fijo por contenido (el mismo dibujo siempre se llama igual y no se repite en la base). El
// "0ecce100-" del principio marca que salió del Excel de Diseño (no se subió en la página).
const PREFIJO_DIBUJO = '0ecce100-';
const nombreDibujo = (datos, ext) => {
  const h = sha1(datos);
  return `${PREFIJO_DIBUJO}${h.slice(0, 4)}-${h.slice(4, 8)}-${h.slice(8, 12)}-${h.slice(12, 24)}.${ext}`;
};

/** PowerShell abiertos que convierten EMF/WMF/BMP a PNG (cada uno, uno a la vez y en orden). */
const PARALELO = Math.min(16, Math.max(1, Number(process.env.FICHAS_PARALELO) || 6));
const convertidores = [];
function nuevoConvertidor() {
  const ps = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(RAIZ, 'scripts', 'dibujo-a-png.ps1')], {
    stdio: ['pipe', 'pipe', 'ignore'],
    windowsHide: true,
  });
  const c = { ps, pendientes: [], resto: '' };
  ps.stdout.setEncoding('utf8');
  ps.stdout.on('data', (t) => {
    c.resto += t;
    let i;
    while ((i = c.resto.indexOf('\n')) >= 0) {
      const linea = c.resto.slice(0, i).trim();
      c.resto = c.resto.slice(i + 1);
      c.pendientes.shift()?.(linea);
    }
  });
  ps.on('exit', () => {
    const k = convertidores.indexOf(c);
    if (k >= 0) convertidores.splice(k, 1);
    for (const f of c.pendientes) f('error: se cerró el convertidor de dibujos');
    c.pendientes = [];
  });
  convertidores.push(c);
  return c;
}
const cerrarConvertidores = () => { for (const c of convertidores) c.ps.stdin.end(); };
function convertir(entrada, salida, extra = '') {
  if (process.platform !== 'win32') return Promise.resolve('error: los dibujos EMF solo se pueden convertir en Windows');
  // El menos ocupado; se abren hasta PARALELO.
  let c = convertidores.reduce((m, x) => (!m || x.pendientes.length < m.pendientes.length ? x : m), null);
  if (!c || (c.pendientes.length > 0 && convertidores.length < PARALELO)) c = nuevoConvertidor();
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve('error: el dibujo tardó demasiado'), 60_000);
    c.pendientes.push((r) => {
      clearTimeout(timer);
      resolve(r);
    });
    c.ps.stdin.write(`${entrada}|${salida}|${ANCHO_DIBUJO}${extra}\n`);
  });
}

/** BMP completo a partir del DIB de Office Art (le falta la cabecera de archivo de 14 bytes). */
function bmpDeDib(dib) {
  const tamCab = dib.readUInt32LE(0);
  const bits = dib.readUInt16LE(14);
  const colores = dib.readUInt32LE(32) || (bits <= 8 ? 1 << bits : 0);
  const cab = Buffer.alloc(14);
  cab.write('BM', 0, 'latin1');
  cab.writeUInt32LE(14 + dib.length, 2);
  cab.writeUInt32LE(14 + tamCab + colores * 4, 10);
  return Buffer.concat([cab, dib]);
}

/**
 * Dibujos de la ficha listos para la base: [{ nombre, tipo, datos }] y los que no se pudieron pasar a
 * imagen (advertencias). El primero es el frente, el segundo la espalda; si hay más, van como muestras.
 */
let numTemp = 0;
async function dibujosListos(buf, hoja) {
  const lista = [];
  const avisos = [];
  // Ancho de columnas y alto de filas, para dibujar cada figura con la forma con que se ve en el Excel.
  let laHoja = null;
  try {
    laHoja = XLSX.read(buf, { type: 'buffer', cellStyles: true, sheets: [hoja] }).Sheets[hoja] ?? null;
  } catch {
    laHoja = null;
  }
  for (const d of dibujosDeFicha(buf, hoja)) {
    const r = d.recorte ?? { arriba: 0, abajo: 0, izquierda: 0, derecha: 0 };
    const recortada = Object.values(r).some((v) => Math.abs(v) > 0.001);
    const proporcion = proporcionEnHoja(d.ancla, laHoja);
    // Recorte (izq., arriba, der., abajo) y proporción ancho/alto como se ve en la hoja.
    const extra = `|${r.izquierda}|${r.arriba}|${r.derecha}|${r.abajo}|${proporcion ?? 0}`;
    if ((d.formato === 'png' || d.formato === 'jpeg') && process.platform === 'win32' && (recortada || proporcion)) {
      // También pasa por el dibujante para recortarla y darle la forma de la hoja.
      d.formato = d.formato === 'png' ? 'png' : 'jpg';
    } else if (d.formato === 'png' || d.formato === 'jpeg') {
      const ext = d.formato === 'png' ? 'png' : 'jpg';
      lista.push({ nombre: nombreDibujo(d.datos, ext), tipo: ext === 'png' ? 'image/png' : 'image/jpeg', datos: d.datos });
      continue;
    }
    if (!['emf', 'wmf', 'dib', 'png', 'jpg'].includes(d.formato)) {
      avisos.push(`Un dibujo viene en formato ${d.formato.toUpperCase()} y no se pudo mostrar`);
      continue;
    }
    fs.mkdirSync(TEMP, { recursive: true });
    const base = path.join(TEMP, `${process.pid}-${++numTemp}-${sha1(d.datos).slice(0, 12)}`);
    const entrada = `${base}-entrada.${d.formato === 'dib' ? 'bmp' : d.formato}`;
    const salida = `${base}.png`;
    try {
      fs.writeFileSync(entrada, d.formato === 'dib' ? bmpDeDib(d.datos) : d.datos);
      const res = await convertir(entrada, salida, extra);
      if (res !== 'ok') {
        avisos.push(`Un dibujo de la ficha no se pudo pasar a imagen (${res.replace(/^error:\s*/, '')})`);
        continue;
      }
      const png = fs.readFileSync(salida);
      lista.push({ nombre: nombreDibujo(png, 'png'), tipo: 'image/png', datos: png });
    } finally {
      fs.rmSync(entrada, { force: true });
      fs.rmSync(salida, { force: true });
    }
  }
  const TIPOS = ['frente', 'espalda'];
  return { dibujos: lista.map((x, i) => ({ ...x, lugar: TIPOS[i] ?? 'muestra' })), avisos };
}

/** Lee la ficha y sus dibujos. */
async function leerTodo(buf, archivo) {
  const leido = leerFichaExcel(buf, archivo);
  if (!leido.ok) return { leido, dibujos: [] };
  const { dibujos, avisos } = await dibujosListos(buf, leido.hoja);
  leido.advertencias.push(...avisos);
  leido.datos.imagenes = dibujos.map((d) => ({ url: `/api/uploads/${d.nombre}`, tipo: d.lugar }));
  return { leido, dibujos };
}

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
  // Los dibujos se dejan como PNG en esta carpeta para mirarlos.
  const carpetaDibujos = path.join(os.tmpdir(), 'fichas-probar-dibujos');
  fs.mkdirSync(carpetaDibujos, { recursive: true });
  for (const a of archivos) {
    const { leido, dibujos } = await leerTodo(await fsp.readFile(a), path.basename(a));
    console.log(`\n═══ ${path.basename(a)} ═══`);
    console.log(JSON.stringify(leido, null, 2));
    dibujos.forEach((d, i) => {
      const f = path.join(carpetaDibujos, `${path.basename(a, path.extname(a))}-${i + 1}-${d.lugar}.${d.nombre.split('.').pop()}`);
      fs.writeFileSync(f, d.datos);
      console.log(`dibujo ${i + 1} (${d.lugar}): ${f} · ${(d.datos.length / 1024).toFixed(0)} KB`);
    });
  }
  cerrarConvertidores();
  process.exit(0);
}

const HISTORICO = args.includes('--historico');
// --forzar: vuelve a leer todos los archivos aunque no hayan cambiado (ej. para agregar los dibujos a las ya cargadas).
const FORZAR = args.includes('--forzar');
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
  // El vigilante de Windows (npm run fichas:instalar) lo intenta arrancar cada 5 minutos: si ya está
  // corriendo, se cierra callado para no llenar el registro. En una ventana sí se avisa.
  if (process.stdout.isTTY) log('Ya hay un agente de fichas corriendo en este PC: este se cierra.');
  process.exit(0);
}

// Si algo inesperado lo tumba, que quede escrito por qué; el vigilante lo vuelve a prender en 5 minutos.
process.on('uncaughtException', (e) => {
  log(`Agente de fichas se cayó por un error inesperado: ${e?.stack || e}`);
  process.exit(1);
});
process.on('unhandledRejection', (e) => {
  log(`Agente de fichas se cayó por un error inesperado: ${e?.stack || e}`);
  process.exit(1);
});
process.on('exit', (codigo) => {
  if (codigo) log(`Agente de fichas cerrado (código ${codigo}). El vigilante lo vuelve a prender en unos minutos.`);
});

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
        const enCarpeta = new Set(archivos.map((a) => a.archivo));
        const cambiados = archivos.filter((a) => {
          const c = b.conocidos.get(a.archivo);
          return FORZAR || !c || c.modificado !== a.modificado.getTime();
        });
        if (!cambiados.length) {
          if (b.error) log(`${b.nombre}: conexión recuperada.`);
          b.error = null;
          continue;
        }
        if (primeraVez || cambiados.length > 5) log(`${b.nombre}: ${cambiados.length} archivo(s) nuevos o cambiados…`);
        const cuenta = { nueva: 0, actualizada: 0, igual: 0, avisada: 0, duplicada: 0, error: 0 };
        let sinLeer = 0;
        let fallosSeguidos = 0;
        let carpetaPerdida = false;
        // Varias fichas a la vez (FICHAS_PARALELO, 6 por defecto): leer por la red y guardar en Railway tarda.
        let siguiente = 0;
        const procesar = async (a) => {
          let buf;
          try {
            buf = await fsp.readFile(path.join(CARPETA, a.archivo));
          } catch (e) {
            sinLeer++;
            fallosSeguidos++;
            // Varios fallos seguidos: puede que la carpeta (el PC de Diseño) se haya caído de la red.
            if (fallosSeguidos >= 5) {
              try {
                await fsp.access(CARPETA);
              } catch {
                carpetaPerdida = true;
                log(`${b.nombre}: se perdió la carpeta ${CARPETA} (¿el PC de Diseño se apagó o salió de la red?). Se detiene esta vuelta; las que faltan se cargan cuando vuelva.`);
                return;
              }
            }
            // Abierto en Excel o guardándose: se intenta en la siguiente vuelta.
            if (!HISTORICO) log(`${a.archivo}: no se pudo leer ahora (${e?.code || e?.message}); se reintenta.`);
            return;
          }
          fallosSeguidos = 0;
          const hash = sha1(buf);
          let r;
          let leido;
          let dibujos;
          try {
            ({ leido, dibujos } = await leerTodo(buf, a.archivo));
          } catch (e) {
            r = { accion: 'error', error: String(e?.message || e).split('\n').filter(Boolean).pop() };
          }
          if (!r) {
            try {
              // Los dibujos van a la tabla de imágenes (si ya estaban, no se repiten).
              if (dibujos.length) {
                await b.db.imagen.createMany({ data: dibujos.map((d) => ({ nombre: d.nombre, tipo: d.tipo, datos: d.datos })), skipDuplicates: true });
              }
              r = await importarFicha(b.db, { archivo: a.archivo, modificado: a.modificado, hash, leido, historico: HISTORICO, forzar: FORZAR, enCarpeta });
            } catch (e) {
              // Falló al guardar en la base (internet o Railway caído un momento): NO se marca como vista,
              // así se vuelve a intentar en la siguiente vuelta y la OP nueva no se pierde.
              cuenta.error++;
              log(`${a.archivo}: no se pudo guardar en ${b.nombre} (${String(e?.message || e).split('\n').filter(Boolean).pop()}); se reintenta en la siguiente vuelta.`);
              return;
            }
          }
          cuenta[r.accion] = (cuenta[r.accion] ?? 0) + 1;
          // Los errores de lectura del Excel se recuerdan con su fecha para no repetirlos cada vuelta (se reintenta si el archivo cambia).
          b.conocidos.set(a.archivo, { modificado: a.modificado.getTime(), hash });
          if (r.accion === 'error') log(`${a.archivo}: ERROR · ${r.error}`);
          else if (r.accion === 'duplicada') log(`${a.archivo}: misma OP y referencia que ${r.otro}; se deja la de ${r.otro} (no se carga dos veces).`);
          else if (!HISTORICO && r.accion !== 'igual') {
            const que = { nueva: 'nueva OP → pendiente para Cortes', actualizada: `actualizada (${r.estado.toLowerCase().replace('_', ' ')})`, avisada: 'Diseño la cambió pero ya está finalizada: solo se avisa' };
            log(`${a.archivo}: ${que[r.accion]}`);
          }
          const hechos = Object.values(cuenta).reduce((x, y) => x + y, 0);
          if (cambiados.length > 50 && hechos % 250 === 0) log(`  … ${hechos} de ${cambiados.length}`);
        };
        await Promise.all(Array.from({ length: Math.min(PARALELO, cambiados.length) }, async () => {
          while (!carpetaPerdida && siguiente < cambiados.length) await procesar(cambiados[siguiente++]);
        }));
        if (HISTORICO || cambiados.length > 5) {
          log(`${b.nombre}: listo en ${((Date.now() - inicio) / 1000).toFixed(0)} s · nuevas ${cuenta.nueva} · actualizadas ${cuenta.actualizada} · sin cambios ${cuenta.igual} · avisadas ${cuenta.avisada} · repetidas ${cuenta.duplicada} · con error ${cuenta.error} · sin poder leer ${sinLeer}`);
        }
        if (carpetaPerdida) {
          if (HISTORICO) process.exitCode = 1;
          throw new Error(`no se pudo leer la carpeta ${CARPETA}`);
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
  process.exit(process.exitCode ?? 0);
};
if (HISTORICO) {
  cerrarConvertidores();
  if (process.exitCode) log('Carga inicial INCOMPLETA: se perdió la carpeta. Cuando vuelva, corre otra vez el mismo comando (salta las que ya están).');
  else log('Carga inicial terminada. Ahora deja corriendo "npm run fichas:instalar" para que las OP nuevas lleguen solas.');
  await cerrar();
}
setInterval(revisar, CADA);
process.on('SIGINT', cerrar);
process.on('SIGTERM', cerrar);
