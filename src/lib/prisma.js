import { PrismaClient } from '@prisma/client';

// Una sola conexión compartida (evita abrir conexiones de más en desarrollo).
const globalParaPrisma = globalThis;

export const prisma = globalParaPrisma.__prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== 'production') {
  globalParaPrisma.__prisma = prisma;
}
