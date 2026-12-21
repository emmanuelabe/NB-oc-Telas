// Rollos con QR sin OC que se registraron antes de que la app los descontara del saldo sin QR: saca sus
// metros de ese saldo para que la tela no quede contada dos veces. Se corre una sola vez en cada base,
// después de actualizar la app. Volver a correrlo no descuenta de nuevo.
//   node scripts/ajustar-qr-sin-oc.mjs                      solo muestra lo que haría
//   node scripts/ajustar-qr-sin-oc.mjs --aplicar            lo guarda
//   node scripts/ajustar-qr-sin-oc.mjs --excepto 3,8        no toca SOC-00003 ni SOC-00008 (tela nueva que no estaba en el saldo)
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const aplicar = process.argv.includes('--aplicar');
const i = process.argv.indexOf('--excepto');
const excepto = new Set(i > 0 ? String(process.argv[i + 1] ?? '').split(',').map(Number) : []);
const codigo = (id) => `SOC-${String(id).padStart(5, '0')}`;
const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());

async function main() {
  console.log(`Base: ${new URL(process.env.DATABASE_URL).host}`);
  const rollos = await prisma.rolloSinOc.findMany({
    where: { registro: { isNot: null }, metraje: { gt: 0 } },
    orderBy: { id: 'asc' },
    include: { tela: { select: { referencia: true, color: true } }, registro: { select: { usuarioId: true } } },
  });
  const saldos = new Map();
  let cambios = 0;
  await prisma.$transaction(async (tx) => {
    for (const r of rollos) {
      const motivo = `Se le puso QR al rollo ${codigo(r.id)}`; // el mismo de movimientos-tela/service.js
      if (excepto.has(r.id) || (await tx.movimientoTela.count({ where: { motivo } }))) continue;
      if (!saldos.has(r.telaId)) {
        const { _sum } = await tx.movimientoTela.aggregate({ where: { telaId: r.telaId }, _sum: { metros: true } });
        saldos.set(r.telaId, Number(_sum.metros ?? 0));
      }
      const saldo = saldos.get(r.telaId);
      const metros = Math.round(Math.min(saldo, Number(r.metraje)) * 100) / 100;
      if (metros <= 0) continue;
      saldos.set(r.telaId, saldo - metros);
      cambios++;
      console.log(`${codigo(r.id)}  ${r.tela.referencia} ${r.tela.color ?? ''}: saldo sin QR ${saldo.toFixed(2)} -> ${(saldo - metros).toFixed(2)} m`);
      if (!aplicar) continue;
      const precio = await tx.movimientoTela.findFirst({
        where: { telaId: r.telaId, precioMetro: { not: null } },
        orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
        select: { precioMetro: true },
      });
      // Se descuenta del lote más viejo que aún tiene tela, como los demás ajustes.
      const lotes = await tx.movimientoTela.groupBy({
        by: ['anioLote'],
        where: { telaId: r.telaId, anioLote: { not: null } },
        _sum: { metros: true },
        orderBy: { anioLote: 'asc' },
      });
      const lote = lotes.find((l) => Number(l._sum.metros) > 0.005) ?? lotes.at(-1);
      await tx.movimientoTela.create({
        data: {
          telaId: r.telaId, tipo: 'AJUSTE', metros: -metros, fecha: new Date(`${hoy}T00:00:00Z`), motivo, origen: 'APP',
          precioMetro: precio?.precioMetro ?? null, anioLote: lote?.anioLote ?? null, usuarioId: r.registro.usuarioId,
        },
      });
    }
  }, { timeout: 120000 });
  console.log(cambios ? `${cambios} rollo(s) ${aplicar ? 'descontados' : 'por descontar. Con --aplicar se guarda'}.` : 'No hay nada que ajustar.');
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
