// Copia de seguridad de PRODUCCIÓN: la base de datos y las fotos.
// Uso (desde la carpeta del proyecto de desarrollo):
//   node scripts/respaldo.mjs       (o doble clic en RESPALDAR-PRODUCCION.bat)
//
// Crea C:\nauty-respaldos\respaldo-AAAA-MM-DD_HHMM\ con:
//   - base-de-datos.dump  -> copia completa de la base de producción (pg_dump)
//   - uploads\            -> todas las fotos
//   - LEEME.txt           -> cómo restaurar
// Guarda los últimos 30 respaldos y borra los más viejos.
// No cambia nada en producción: solo lee.
import fs from 'node:fs';
import path from 'node:path';
import { execSync, spawnSync } from 'node:child_process';

const PRODUCCION = process.env.CARPETA_PRODUCCION || 'C:\\nauty-produccion';
const RESPALDOS = process.env.CARPETA_RESPALDOS || 'C:\\nauty-respaldos';
const CUANTOS_GUARDAR = 30;

const paso = (texto) => console.log(`\n=== ${texto} ===`);
const fallar = (mensaje) => {
  console.error(`\nERROR: ${mensaje}`);
  process.exit(1);
};

function leerEnv(archivo) {
  const valores = {};
  for (const linea of fs.readFileSync(archivo, 'utf8').split(/\r?\n/)) {
    const m = linea.match(/^\s*([A-Z0-9_]+)\s*=\s*"?(.*?)"?\s*$/);
    if (m) valores[m[1]] = m[2];
  }
  return valores;
}

// postgresql://usuario:clave@servidor:puerto/base?schema=public -> partes (sin mostrar la clave).
function partesConexion(url) {
  const m = String(url).match(/^postgres(?:ql)?:\/\/([^:@/]+)(?::([^@]*))?@([^:/?]+)(?::(\d+))?\/([^?]+)/);
  if (!m) return null;
  return {
    usuario: decodeURIComponent(m[1]),
    clave: decodeURIComponent(m[2] ?? ''),
    servidor: m[3],
    puerto: m[4] || '5432',
    base: decodeURIComponent(m[5]),
  };
}

// Busca pg_dump: primero en el PATH y si no, en la instalación de PostgreSQL (la versión más nueva).
function buscarPgDump() {
  try {
    const comando = process.platform === 'win32' ? 'where pg_dump' : 'command -v pg_dump';
    const ruta = execSync(comando, { stdio: 'pipe', shell: true }).toString().split(/\r?\n/)[0].trim();
    if (ruta) return ruta;
  } catch {
    /* no está en el PATH */
  }
  if (process.platform === 'win32') {
    for (const base of ['C:\\Program Files\\PostgreSQL', 'C:\\Program Files (x86)\\PostgreSQL']) {
      if (!fs.existsSync(base)) continue;
      const versiones = fs
        .readdirSync(base)
        .filter((v) => fs.existsSync(path.join(base, v, 'bin', 'pg_dump.exe')))
        .sort((a, b) => parseFloat(b) - parseFloat(a));
      if (versiones.length) return path.join(base, versiones[0], 'bin', 'pg_dump.exe');
    }
  }
  return null;
}

// Copia una carpeta archivo por archivo (sin fs.cpSync, que en algunas versiones de Node
// para Windows se cierra sin avisar).
function copiarCarpeta(origen, destino) {
  fs.mkdirSync(destino, { recursive: true });
  let archivos = 0;
  for (const entrada of fs.readdirSync(origen, { withFileTypes: true })) {
    const de = path.join(origen, entrada.name);
    const a = path.join(destino, entrada.name);
    if (entrada.isDirectory()) archivos += copiarCarpeta(de, a);
    else if (entrada.isFile()) {
      fs.copyFileSync(de, a);
      archivos += 1;
    }
  }
  return archivos;
}

const dos = (n) => String(n).padStart(2, '0');
const ahora = new Date();
const nombre = `respaldo-${ahora.getFullYear()}-${dos(ahora.getMonth() + 1)}-${dos(ahora.getDate())}_${dos(ahora.getHours())}${dos(ahora.getMinutes())}`;
const carpeta = path.join(RESPALDOS, nombre);

// 1. Datos de conexión de producción
paso('Leyendo la configuración de producción');
const archivoEnv = path.join(PRODUCCION, '.env');
if (!fs.existsSync(archivoEnv)) fallar(`No se encontró ${archivoEnv}. ¿Está preparada la producción?`);
const env = leerEnv(archivoEnv);
const conexion = partesConexion(env.DATABASE_URL);
if (!conexion) fallar('No se pudo leer DATABASE_URL del .env de producción.');
console.log(`Base de datos: ${conexion.base} en ${conexion.servidor}:${conexion.puerto}`);

const pgDump = buscarPgDump();
if (!pgDump) fallar('No se encontró pg_dump. Revisa que PostgreSQL esté instalado en este PC.');

fs.mkdirSync(carpeta, { recursive: true });

// 2. Base de datos
paso('Copiando la base de datos (pg_dump)');
const archivoDump = path.join(carpeta, 'base-de-datos.dump');
const r = spawnSync(
  pgDump,
  ['-h', conexion.servidor, '-p', conexion.puerto, '-U', conexion.usuario, '-d', conexion.base, '-F', 'c', '--no-owner', '-f', archivoDump],
  { stdio: 'inherit', env: { ...process.env, PGPASSWORD: conexion.clave } },
);
if (r.status !== 0 || !fs.existsSync(archivoDump) || fs.statSync(archivoDump).size === 0) {
  fs.rmSync(carpeta, { recursive: true, force: true });
  fallar('pg_dump no pudo copiar la base de datos (mira el mensaje de arriba). No se guardó el respaldo.');
}
console.log(`Listo: ${(fs.statSync(archivoDump).size / 1024 / 1024).toFixed(2)} MB`);

// 3. Fotos
paso('Copiando las fotos');
const carpetaFotos = path.resolve(PRODUCCION, env.UPLOAD_DIR || 'uploads');
if (fs.existsSync(carpetaFotos)) {
  const n = copiarCarpeta(carpetaFotos, path.join(carpeta, 'uploads'));
  console.log(`Listo: ${n} fotos copiadas.`);
} else {
  console.log('No hay carpeta de fotos todavía (nada que copiar).');
}

// 4. Instrucciones para restaurar
fs.writeFileSync(
  path.join(carpeta, 'LEEME.txt'),
  [
    `Respaldo de producción de Nauty Blue - ${ahora.toLocaleString('es-CO')}`,
    '',
    'Contiene:',
    '  base-de-datos.dump  -> copia completa de la base de datos de producción',
    '  uploads\\            -> fotos',
    '',
    'Para restaurar (solo si se perdió la información; pide ayuda antes):',
    '  1. Crear una base vacía en PostgreSQL (ej. nauty_restaurada).',
    '  2. pg_restore --no-owner -d "postgresql://USUARIO:CLAVE@localhost:5432/nauty_restaurada" base-de-datos.dump',
    '  3. Copiar la carpeta uploads a C:\\nauty-produccion\\uploads',
    '  4. Cambiar DATABASE_URL en C:\\nauty-produccion\\.env a la base restaurada y prender el servidor.',
    '',
  ].join('\r\n'),
);

// 5. Borrar respaldos viejos (se guardan los últimos 30)
const viejos = fs
  .readdirSync(RESPALDOS, { withFileTypes: true })
  .filter((e) => e.isDirectory() && /^respaldo-\d{4}-\d{2}-\d{2}_\d{4}$/.test(e.name))
  .map((e) => e.name)
  .sort()
  .reverse()
  .slice(CUANTOS_GUARDAR);
for (const v of viejos) fs.rmSync(path.join(RESPALDOS, v), { recursive: true, force: true });
if (viejos.length) console.log(`\nSe borraron ${viejos.length} respaldo(s) viejo(s) (se guardan los últimos ${CUANTOS_GUARDAR}).`);

paso('¡Respaldo listo!');
console.log(`Quedó en: ${carpeta}`);
console.log('Recomendado: copia esa carpeta también a una USB o a Google Drive.');
