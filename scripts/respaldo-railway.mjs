// Copia de seguridad de la base de Railway (la que usa el plan piloto). Las fotos y los dibujos de
// las fichas están dentro de la base (tabla imagenes), así que con este archivo queda todo.
//   npm run respaldo:railway        (o doble clic en RESPALDAR-RAILWAY.bat)
//   npm run respaldo:programar      → lo deja corriendo solo todos los días a las 6:30 p. m.
// Lee RAILWAY_DATABASE_URL (o, si no está, DATABASE_URL) del .env de esta carpeta.
// Guarda en C:\Dumesa\respaldos (o CARPETA_RESPALDOS) y deja los últimos 30. Solo lee la base.
import fs from 'node:fs';
import path from 'node:path';
import { execSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (fs.existsSync(path.join(RAIZ, '.env'))) process.loadEnvFile(path.join(RAIZ, '.env'));
const RESPALDOS = process.env.CARPETA_RESPALDOS || 'C:\\Dumesa\\respaldos';
const CUANTOS_GUARDAR = 30;
const fallar = (m) => {
  console.error(`\nERROR: ${m}`);
  process.exit(1);
};

const url = process.env.RAILWAY_DATABASE_URL || process.env.DATABASE_URL;
if (!url) fallar('No hay RAILWAY_DATABASE_URL ni DATABASE_URL en el .env.');
let servidor;
try {
  servidor = new URL(url).host;
} catch {
  fallar('La dirección de la base en el .env no es válida.');
}

function buscarPgDump() {
  if (process.platform === 'win32') {
    // La versión más nueva instalada (pg_dump debe ser igual o más nuevo que el servidor).
    for (const base of ['C:\\Program Files\\PostgreSQL', 'C:\\Program Files (x86)\\PostgreSQL']) {
      if (!fs.existsSync(base)) continue;
      const v = fs.readdirSync(base).filter((d) => fs.existsSync(path.join(base, d, 'bin', 'pg_dump.exe'))).sort((a, b) => parseFloat(b) - parseFloat(a));
      if (v.length) return path.join(base, v[0], 'bin', 'pg_dump.exe');
    }
  }
  try {
    return execSync(process.platform === 'win32' ? 'where pg_dump' : 'command -v pg_dump', { stdio: 'pipe', shell: true }).toString().split(/\r?\n/)[0].trim() || null;
  } catch {
    return null;
  }
}
const pgDump = buscarPgDump();
if (!pgDump) fallar('No se encontró pg_dump. Revisa que PostgreSQL esté instalado en este PC.');

const p2 = (n) => String(n).padStart(2, '0');
const t = new Date();
const archivo = path.join(RESPALDOS, `railway-${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}_${p2(t.getHours())}${p2(t.getMinutes())}.dump`);
fs.mkdirSync(RESPALDOS, { recursive: true });
console.log(`Respaldando la base de ${servidor} en ${archivo} …`);
// La URL va como "dbname": pg_dump la entiende completa (usuario, clave, servidor) sin mostrarla.
const r = spawnSync(pgDump, ['--dbname', url.split('?')[0], '-F', 'c', '--no-owner', '-f', archivo], { stdio: 'inherit' });
if (r.status !== 0 || !fs.existsSync(archivo) || fs.statSync(archivo).size === 0) {
  fs.rmSync(archivo, { force: true });
  fallar('pg_dump no pudo copiar la base (mira el mensaje de arriba). No se guardó el respaldo.');
}
console.log(`Listo: ${(fs.statSync(archivo).size / 1024 / 1024).toFixed(1)} MB`);

const viejos = fs.readdirSync(RESPALDOS).filter((f) => /^railway-\d{4}-\d{2}-\d{2}_\d{4}\.dump$/.test(f)).sort().reverse().slice(CUANTOS_GUARDAR);
for (const v of viejos) fs.rmSync(path.join(RESPALDOS, v), { force: true });
if (viejos.length) console.log(`Se borraron ${viejos.length} respaldo(s) viejo(s) (quedan los últimos ${CUANTOS_GUARDAR}).`);
console.log('Para restaurar: pg_restore --no-owner --clean -d "<dirección de la base>" <archivo>.dump (pide ayuda antes).');
