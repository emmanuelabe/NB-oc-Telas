// Sube a la base de datos las fotos que solo están en la carpeta "uploads" de ESTE computador.
// Uso (desde la carpeta del proyecto):   npm run fotos:subir
//
// Desde que las fotos se guardan en la base de datos, todos las ven. Las que se subieron antes
// quedaron en el disco del computador donde se subieron: cada quien corre esto una vez en su PC
// (y en el servidor de producción) para que los demás también las vean.
// No borra nada: las fotos que ya están en la base se saltan, y la carpeta uploads queda igual.
import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';

try {
  process.loadEnvFile?.('.env');
} catch {
  /* sin .env: se usan las variables del sistema */
}

const carpeta = path.resolve(process.cwd(), (process.env.UPLOAD_DIR || '').trim().replace(/^["']|["']$/g, '').trim() || 'uploads');
const TIPOS = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const valido = (n) => /^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(n);

const prisma = new PrismaClient();
try {
  if (!fs.existsSync(carpeta)) {
    console.log(`No existe la carpeta de fotos ${carpeta}: no hay nada que subir.`);
    process.exit(0);
  }
  const archivos = fs.readdirSync(carpeta).filter(valido);
  const yaEstan = new Set(
    (await prisma.imagen.findMany({ where: { nombre: { in: archivos } }, select: { nombre: true } })).map((x) => x.nombre),
  );
  let subidas = 0;
  for (const nombre of archivos) {
    if (yaEstan.has(nombre)) continue;
    const datos = fs.readFileSync(path.join(carpeta, nombre));
    await prisma.imagen.create({ data: { nombre, tipo: TIPOS[nombre.split('.').pop()], datos } }).catch(() => {});
    subidas++;
  }
  console.log(`Carpeta: ${carpeta}`);
  console.log(`Fotos encontradas: ${archivos.length} · ya estaban en la base: ${yaEstan.size} · subidas ahora: ${subidas}`);
} finally {
  await prisma.$disconnect();
}
