// Crea el usuario administrador inicial. Uso: npm run db:seed
// Con "--opcional" (lo usa Railway al arrancar): si faltan ADMIN_EMAIL/ADMIN_PASSWORD no falla,
// solo avisa; y si el administrador ya existe, no hace nada.
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

async function main() {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  const nombre = process.env.ADMIN_NOMBRE || 'Administrador';

  if (!email || password.length < 8) {
    if (process.argv.includes('--opcional')) {
      console.log('No se creó administrador: faltan ADMIN_EMAIL y ADMIN_PASSWORD (mínimo 8 caracteres).');
      return;
    }
    throw new Error('Define ADMIN_EMAIL y ADMIN_PASSWORD (mínimo 8 caracteres) en el archivo .env');
  }

  const existe = await prisma.usuario.findUnique({ where: { email } });
  if (existe) {
    console.log(`El usuario ${email} ya existe. No se hizo ningún cambio.`);
    return;
  }

  await prisma.usuario.create({
    data: { nombre, email, passwordHash: await bcrypt.hash(password, 10), rol: 'ADMIN' },
  });
  console.log(`Administrador creado: ${email}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
