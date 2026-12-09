// Prepara o actualiza la copia de PRODUCCIÓN del proyecto (el servidor) en otra carpeta.
// Uso (desde la carpeta del proyecto de desarrollo):
//   node scripts/produccion.mjs preparar     -> la primera vez
//   node scripts/produccion.mjs actualizar   -> para pasar cambios nuevos al servidor
// (o con doble clic en PREPARAR-PRODUCCION.bat / ACTUALIZAR-PRODUCCION.bat)
//
// Nunca toca la base de datos de desarrollo ni las fotos ni el .env de producción.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ORIGEN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DESTINO = process.env.CARPETA_PRODUCCION || 'C:\\nauty-produccion';
const BASE_PRODUCCION = process.env.BASE_PRODUCCION || 'nauty_produccion';
const PUERTO_PRODUCCION = 3001;
const modo = process.argv[2];

// Lo que NO se copia a producción.
const EXCLUIR_EN_CUALQUIER_PARTE = new Set(['node_modules', '.next', '.git']);
const EXCLUIR_EN_LA_RAIZ = new Set(['.env', 'uploads', 'certificates', 'main']);

const paso = (texto) => console.log(`\n=== ${texto} ===`);
const correr = (comando, cwd = DESTINO) => execSync(comando, { cwd, stdio: 'inherit', shell: true });

function leerEnv(archivo) {
  const valores = {};
  for (const linea of fs.readFileSync(archivo, 'utf8').split(/\r?\n/)) {
    const m = linea.match(/^\s*([A-Z0-9_]+)\s*=\s*"?(.*?)"?\s*$/);
    if (m) valores[m[1]] = m[2];
  }
  return valores;
}

// Copia una carpeta archivo por archivo (sin fs.cpSync, que en algunas versiones de Node
// para Windows se cierra sin avisar).
function copiarCarpeta(origen, destino, relativo = '') {
  fs.mkdirSync(destino, { recursive: true });
  let archivos = 0;
  for (const entrada of fs.readdirSync(origen, { withFileTypes: true })) {
    const nombre = entrada.name;
    if (EXCLUIR_EN_CUALQUIER_PARTE.has(nombre)) continue;
    if (!relativo && EXCLUIR_EN_LA_RAIZ.has(nombre)) continue;
    const de = path.join(origen, nombre);
    const a = path.join(destino, nombre);
    if (entrada.isDirectory()) archivos += copiarCarpeta(de, a, path.join(relativo, nombre));
    else if (entrada.isFile()) {
      fs.copyFileSync(de, a);
      archivos += 1;
    }
  }
  return archivos;
}

function copiarProyecto() {
  paso(`Copiando el proyecto a ${DESTINO}`);
  const archivos = copiarCarpeta(ORIGEN, DESTINO);
  console.log(`Listo: ${archivos} archivos copiados.`);
}

// Apaga el servidor de producción si está prendido (en Windows, si sigue prendido bloquea
// archivos y la actualización falla o queda a medias).
function apagarServidor() {
  if (process.platform !== 'win32') return;
  paso(`Apagando el servidor de producción (puerto ${PUERTO_PRODUCCION}) si está prendido`);
  let salida = '';
  try {
    salida = execSync('netstat -ano -p tcp', { stdio: 'pipe' }).toString();
  } catch {
    return;
  }
  const pids = new Set();
  for (const linea of salida.split(/\r?\n/)) {
    const partes = linea.trim().split(/\s+/);
    // Proto  Dirección local  Dirección remota  Estado (LISTENING o ESCUCHANDO en Windows en español)  PID
    if (partes.length >= 5 && partes[1].endsWith(`:${PUERTO_PRODUCCION}`) && /LISTEN|ESCUCHA/i.test(partes[3])) pids.add(partes[4]);
  }
  if (!pids.size) {
    console.log('No estaba prendido.');
    return;
  }
  for (const pid of pids) {
    try {
      execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'pipe' });
      console.log(`Servidor apagado (proceso ${pid}).`);
    } catch {
      console.log(`No se pudo apagar el proceso ${pid}: cierra a mano la ventana del servidor de producción.`);
    }
  }
  // Un momento para que Windows suelte los archivos.
  execSync('ping -n 3 127.0.0.1 >nul', { stdio: 'ignore', shell: true });
}

// Vuelve a prender el servidor de producción en otra ventana.
function prenderServidor() {
  if (process.platform !== 'win32') return;
  const bat = path.join(DESTINO, 'INICIAR-PRODUCCION.bat');
  if (!fs.existsSync(bat)) {
    console.log('Para prenderla: doble clic en INICIAR-PRODUCCION.bat');
    return;
  }
  paso('Prendiendo el servidor de producción');
  execSync(`start "Servidor de produccion" cmd /c "${bat}"`, { cwd: DESTINO, stdio: 'ignore', shell: true });
  console.log('Se abrió otra ventana con el servidor: NO la cierres.');
}

function crearEnvProduccion(envDesarrollo) {
  const archivo = path.join(DESTINO, '.env');
  if (fs.existsSync(archivo)) {
    console.log('El .env de producción ya existe: no se cambia.');
    return leerEnv(archivo);
  }
  paso('Creando el .env de producción');
  // Misma conexión que desarrollo, cambiando solo el nombre de la base de datos.
  const urlDev = envDesarrollo.DATABASE_URL ?? '';
  const urlProd = urlDev.replace(/(@[^/]+\/)([^?]+)/, `$1${BASE_PRODUCCION}`);
  if (!urlDev || urlProd === urlDev) throw new Error('No se pudo leer DATABASE_URL del .env de desarrollo');
  const valores = {
    DATABASE_URL: urlProd,
    AUTH_SECRET: crypto.randomBytes(48).toString('base64url'),
    COOKIE_SECURE: 'true',
    UPLOAD_DIR: 'uploads',
    ADMIN_NOMBRE: envDesarrollo.ADMIN_NOMBRE || 'Administrador',
    ADMIN_EMAIL: envDesarrollo.ADMIN_EMAIL || 'admin@nautyblue.com',
    ADMIN_PASSWORD: envDesarrollo.ADMIN_PASSWORD || 'CambiaEstaClave123',
  };
  const texto =
    '# Configuración de PRODUCCIÓN (el servidor). No compartir.\n' +
    Object.entries(valores)
      .map(([k, v]) => `${k}="${v}"`)
      .join('\n') +
    '\n';
  fs.writeFileSync(archivo, texto, 'utf8');
  console.log(`Creado ${archivo}`);
  console.log(`Base de datos: ${BASE_PRODUCCION}. Administrador: ${valores.ADMIN_EMAIL} (misma contraseña que en desarrollo).`);
  return valores;
}

function crearBaseDeDatos(envDesarrollo) {
  paso(`Creando la base de datos ${BASE_PRODUCCION} (si no existe)`);
  const sql = path.join(DESTINO, 'crear-base.sql');
  fs.writeFileSync(sql, `CREATE DATABASE "${BASE_PRODUCCION}";\n`);
  try {
    execSync(`npx prisma db execute --url "${envDesarrollo.DATABASE_URL}" --file crear-base.sql`, {
      cwd: DESTINO,
      stdio: 'pipe',
      shell: true,
    });
    console.log('Base de datos creada.');
  } catch (error) {
    const salida = `${error.stdout ?? ''}${error.stderr ?? ''}`;
    if (/already exists|ya existe/i.test(salida)) console.log('La base de datos ya existía.');
    else {
      console.error(salida);
      throw new Error('No se pudo crear la base de datos. Revisa que PostgreSQL esté encendido.');
    }
  } finally {
    fs.rmSync(sql, { force: true });
  }
}

try {
  if (modo !== 'preparar' && modo !== 'actualizar') {
    console.log('Uso: node scripts/produccion.mjs preparar | actualizar');
    process.exit(1);
  }
  const envDev = path.join(ORIGEN, '.env');
  if (!fs.existsSync(envDev)) throw new Error(`No se encontró ${envDev}`);
  const envDesarrollo = leerEnv(envDev);

  if (modo === 'actualizar' && !fs.existsSync(path.join(DESTINO, '.env'))) {
    throw new Error('Producción aún no está preparada. Primero usa PREPARAR-PRODUCCION.bat');
  }

  apagarServidor();
  copiarProyecto();
  if (modo === 'preparar') crearEnvProduccion(envDesarrollo);

  paso('Instalando dependencias (npm install)');
  correr('npm install');

  if (modo === 'preparar') crearBaseDeDatos(envDesarrollo);

  paso('Actualizando las tablas (prisma migrate deploy)');
  correr('npx prisma migrate deploy');

  paso('Preparando la conexión a la base de datos (prisma generate)');
  correr('npx prisma generate');

  if (modo === 'preparar') {
    paso('Creando el administrador (npm run db:seed)');
    correr('npm run db:seed');
  }

  paso('Compilando la página (npm run build)');
  correr('npm run build');

  paso('¡Producción lista!');
  prenderServidor();
  console.log(`Abre https://nautyblueoc.top (o http://localhost:${PUERTO_PRODUCCION}) y recarga con Ctrl + Shift + R.`);
} catch (error) {
  console.error(`\nERROR: ${error.message}`);
  console.error('No se terminó. Copia este mensaje y pídeme ayuda.');
  process.exit(1);
}
