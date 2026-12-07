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

  copiarProyecto();
  if (modo === 'preparar') crearEnvProduccion(envDesarrollo);

  paso('Instalando dependencias (npm install)');
  correr('npm install');

  if (modo === 'preparar') crearBaseDeDatos(envDesarrollo);

  paso('Actualizando las tablas (prisma migrate deploy)');
  correr('npx prisma migrate deploy');

  if (modo === 'preparar') {
    paso('Creando el administrador (npm run db:seed)');
    correr('npm run db:seed');
  }

  paso('Compilando la página (npm run build)');
  correr('npm run build');

  paso('¡Producción lista!');
  console.log('Para prenderla: doble clic en INICIAR-PRODUCCION.bat');
  console.log('Luego abre http://localhost:3001');
} catch (error) {
  console.error(`\nERROR: ${error.message}`);
  console.error('No se terminó. Copia este mensaje y pídeme ayuda.');
  process.exit(1);
}
