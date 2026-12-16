// Datos de prueba para Corte → Reportes cortes, en la base del .env (DATABASE_URL).
//   node scripts/datos-prueba-reportes.cjs crear   |   node scripts/datos-prueba-reportes.cjs borrar
// Todo va marcado: OP "PRUEBA-RC01…RC10", cortadores PRUEBA005-007, rollos sin OC con
// observación "DATOS DE PRUEBA REPORTES". "borrar" solo quita eso (no toca PRUEBA-REP ni datos reales).
require('dotenv').config();
const { PrismaClient, Prisma } = require('@prisma/client');
const p = new PrismaClient();
const MARCA = 'DATOS DE PRUEBA REPORTES';
const D = (v) => new Prisma.Decimal(Math.round(v * 100) / 100);

let semilla = 7;
const rnd = () => ((semilla = (semilla * 16807) % 2147483647) / 2147483647);
const entre = (a, b) => a + rnd() * (b - a);
const ent = (a, b) => Math.round(entre(a, b));

// Hora de Colombia (UTC-5) → Date.
const hora = (dia, h, m = 0) => new Date(`${dia}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00-05:00`);
const masMin = (d, min) => new Date(d.getTime() + min * 60000);

const TELAS = {
  JR: { tela: 'JACQUARD PRUEBA', color: 'Rosado', ancho: '1,50', precio: '24.900' },
  JL: { tela: 'JACQUARD PRUEBA', color: 'Lila', ancho: '1,50', precio: '24.900' },
  SB: { tela: 'SATÍN PRUEBA', color: 'Blanco', ancho: '1,45', precio: '15.800' },
  SV: { tela: 'SATÍN PRUEBA', color: 'Verde', ancho: '1,45', precio: '15.800' },
  LB: { tela: 'LINO PRUEBA', color: 'Beige', ancho: '1,40', precio: '21.300' },
  DA: { tela: 'DRIL PRUEBA', color: 'Azul', ancho: '1,60', precio: '19.200' },
  PF: { tela: 'PIQUÉ PRUEBA', color: 'Fucsia', ancho: '1,55', precio: '17.600' },
};

// OP, referencia, día, telas, prenda, tallas con proporción, estado, tela fuera de la orden
const ORDENES = [
  ['PRUEBA-RC01', 'PRUEBA-40311', '2026-11-17', ['JR', 'SB'], 'Vestido niña manga corta', { XS: 2, S: 3, M: 3, L: 2 }, 'FINALIZADA'],
  ['PRUEBA-RC02', 'PRUEBA-40312', '2026-11-19', ['DA'], 'Short de dril con bolsillos', { S: 2, M: 3, L: 2 }, 'FINALIZADA'],
  ['PRUEBA-RC03', 'PRUEBA-40318', '2026-11-24', ['LB', 'SB'], 'Blusa de lino con encaje', { XXS: 1, XS: 2, S: 3, M: 2 }, 'FINALIZADA', 'PF'],
  ['PRUEBA-RC04', 'PRUEBA-40320', '2026-11-26', ['PF'], 'Polo de piqué', { S: 3, M: 4, L: 3 }, 'FINALIZADA'],
  ['PRUEBA-RC05', 'PRUEBA-40325', '2026-12-01', ['JL', 'SV'], 'Vestido de fiesta con falda en capas', { MINI: 1, XXS: 2, XS: 3, S: 2 }, 'FINALIZADA'],
  ['PRUEBA-RC06', 'PRUEBA-40331', '2026-12-03', ['DA', 'SB'], 'Jardinera de dril con blusa', { S: 2, M: 2, L: 1 }, 'FINALIZADA', 'JR'],
  ['PRUEBA-RC07', 'PRUEBA-40336', '2026-12-09', ['JR'], 'Falda de jacquard', { XS: 2, S: 3, M: 3 }, 'FINALIZADA'],
  ['PRUEBA-RC08', 'PRUEBA-40340', '2026-12-14', ['LB'], 'Pantalón de lino', { S: 2, M: 3, L: 3 }, 'FINALIZADA'],
  ['PRUEBA-RC09', 'PRUEBA-40344', '2026-12-15', ['SV', 'PF'], 'Conjunto de satín y piqué', { XS: 2, S: 2, M: 2 }, 'EN_PROCESO'],
  ['PRUEBA-RC10', 'PRUEBA-40347', '2026-12-16', ['JL'], 'Vestido de jacquard lila', { S: 3, M: 3 }, 'EN_PROCESO'],
];

async function borrar() {
  const ots = await p.ordenTrabajo.findMany({ where: { op: { startsWith: 'PRUEBA-RC' } }, select: { id: true } });
  const ids = ots.map((o) => o.id);
  const sal = await p.salidaRollo.deleteMany({ where: { OR: [{ ordenTrabajoId: { in: ids } }, { rolloSinOc: { observacion: MARCA } }] } });
  const hojas = await p.ordenCorte.deleteMany({ where: { ordenTrabajoId: { in: ids } } });
  const otsB = await p.ordenTrabajo.deleteMany({ where: { id: { in: ids } } });
  const esc = await p.escaneoRollo.deleteMany({ where: { rolloSinOc: { observacion: MARCA } } });
  const rollos = await p.rolloSinOc.deleteMany({ where: { observacion: MARCA } });
  const cort = await p.cortador.deleteMany({ where: { documento: { in: ['PRUEBA005', 'PRUEBA006', 'PRUEBA007'] } } });
  console.log({ salidas: sal.count, hojas: hojas.count, ordenes: otsB.count, escaneos: esc.count, rollos: rollos.count, cortadores: cort.count });
}

async function cortador(nombre, cargo, documento) {
  return p.cortador.upsert({ where: { documento }, update: {}, create: { nombre, cargo, documento } });
}

async function crear() {
  if (await p.ordenTrabajo.count({ where: { op: { startsWith: 'PRUEBA-RC' } } })) throw new Error('Ya existen: corre "borrar" primero.');
  const C = {
    ana: await p.cortador.findUnique({ where: { documento: 'PRUEBA001' } }),
    beto: await p.cortador.findUnique({ where: { documento: 'PRUEBA002' } }),
    carla: await p.cortador.findUnique({ where: { documento: 'PRUEBA003' } }),
    dora: await p.cortador.findUnique({ where: { documento: 'PRUEBA004' } }),
    eva: await cortador('Eva Prueba', 'Trazador', 'PRUEBA005'),
    fabio: await cortador('Fabio Prueba', 'Extendedor', 'PRUEBA006'),
    gina: await cortador('Gina Prueba', 'Cortador', 'PRUEBA007'),
  };
  const telaId = {};
  for (const t of await p.tela.findMany({ where: { referencia: { contains: 'PRUEBA' } } })) telaId[`${t.referencia}|${t.color}`] = t.id;
  const ADMIN = 1, SALA = 2;

  for (const [n, [op, referencia, dia, claves, prenda, prop, estado, fuera]] of ORDENES.entries()) {
    const par = n % 2 === 0;
    const trazador = par ? C.ana : C.eva;
    const ext = par ? [C.beto, C.fabio] : [C.fabio];
    const cort = par ? [C.dora, C.gina] : [C.gina, C.dora];
    const tiq = [C.carla];

    // ---- Tiempos (jornada 6 a. m. – 6 p. m.) ----
    const ini = hora(dia, 6, ent(30, 50));
    const finTrazo = masMin(ini, ent(60, 120));
    const iniExt = masMin(finTrazo, 10), finExt = masMin(iniExt, ent(110, 170));
    const iniCor = masMin(iniExt, 30), pausaCor = masMin(iniCor, ent(60, 90)), volverCor = masMin(pausaCor, 20), finCor = masMin(finExt, ent(60, 110));
    const iniTiq = masMin(finExt, 15), finTiq = masMin(finCor, ent(40, 70));
    const enProceso = estado === 'EN_PROCESO';
    const sub = [
      { tipo: 'TRAZO', iniciadoEn: ini, terminadoEn: finTrazo, tramos: [[trazador, ini, finTrazo, 'TERMINADO']] },
      { tipo: 'EXTENDIDO', iniciadoEn: iniExt, terminadoEn: enProceso ? null : finExt, tramos: ext.map((c) => [c, iniExt, enProceso ? masMin(iniExt, 75) : finExt, enProceso ? 'PAUSA' : 'TERMINADO']) },
    ];
    if (!enProceso) {
      sub.push(
        { tipo: 'CORTE', iniciadoEn: iniCor, terminadoEn: finCor, tramos: cort.flatMap((c) => [[c, iniCor, pausaCor, 'PAUSA'], [c, volverCor, finCor, 'TERMINADO']]) },
        { tipo: 'TIQUETEO', iniciadoEn: iniTiq, terminadoEn: finTiq, tramos: [[C.carla, iniTiq, finTiq, 'TERMINADO'], [trazador, masMin(iniTiq, 30), finTiq, 'TERMINADO']] },
      );
    } else {
      sub.push({ tipo: 'CORTE', iniciadoEn: null, terminadoEn: null, tramos: [] }, { tipo: 'TIQUETEO', iniciadoEn: null, terminadoEn: null, tramos: [] });
    }

    // ---- Trazos y tendido ----
    const trazos = Array.from({ length: ent(2, 3) }, (_, i) => ({ numero: i + 1, largo: Math.round(entre(2.4, 4.6) * 100) / 100 }));
    const tallasOrden = Object.keys(prop);
    const sumaProp = tallasOrden.reduce((s, t) => s + prop[t], 0);
    const tendidos = claves.map((k) => {
      const capas = trazos.map(() => ent(12, 45));
      const extendidos = capas.reduce((s, c, i) => s + c * trazos[i].largo, 0);
      const retazo = Math.round(entre(0.3, 3.5) * 100) / 100;
      const sesgo = rnd() < 0.4 ? Math.round(entre(0.5, 2.5) * 100) / 100 : null;
      const metros = Math.round((extendidos + retazo + (sesgo ?? 0) + entre(-4, 6)) * 100) / 100;
      const prendas = capas.reduce((s, c) => s + c, 0) * sumaProp;
      const tallas = Object.fromEntries(tallasOrden.map((t) => [t, Math.round((prendas * prop[t]) / sumaProp)]));
      return { ...TELAS[k], capas, extendidos, retazo, sesgo, metros, tallas };
    });
    const unidades = Object.fromEntries(tallasOrden.map((t) => [t, tendidos.reduce((s, x) => s + x.tallas[t], 0)]));
    const totalPrendas = Object.values(unidades).reduce((s, v) => s + v, 0);

    const ot = await p.ordenTrabajo.create({
      data: {
        op, referencia, fecha: new Date(`${dia}T00:00:00Z`), molde: `M-${referencia}`, plu: `PLU-${referencia}`,
        descripcion: `${prenda} (DATOS DE PRUEBA)`,
        lavado: 'Lavar a mano con agua fría. No usar blanqueador.', hilos: 'Hilo 120 al tono', marquilla: 'Nauty Blue + talla',
        tallas: ['MINI', 'XXS', 'XS', 'S', 'M', 'L'].map((t) => ({ talla: t, proporcion: prop[t] ? String(prop[t]) : '', unidades: unidades[t] ? String(unidades[t]) : '', real: '' })),
        telas: tendidos.map((t) => ({
          tela: t.tela, color: t.color, ancho: t.ancho, precio: t.precio, factura: 'FE-PRUEBA', fechaEntrada: '01/11/2026',
          largoTrazo: String(trazos[0].largo).replace('.', ','),
          promedioTeorico: String(Math.round((t.extendidos / Math.max(1, Object.values(t.tallas).reduce((s, v) => s + v, 0))) * 1.05 * 100) / 100).replace('.', ','),
        })),
        estado, iniciadaEn: ini, iniciadaPorId: SALA,
        finalizadaEn: enProceso ? null : masMin(finTiq, 10), finalizadaPorId: enProceso ? null : SALA,
        creadoPorId: ADMIN, creadoEn: hora(dia, 6, 0),
        subprocesos: {
          create: sub.map((s) => ({
            tipo: s.tipo, iniciadoEn: s.iniciadoEn, terminadoEn: s.terminadoEn,
            tramos: { create: s.tramos.map(([c, i, f, cierre]) => ({ cortadorId: c.id, inicio: i, fin: f, cierre })) },
          })),
        },
      },
    });

    // ---- Rollos (sin OC, de prueba) y su salida ----
    const usarRollos = async (t, cerrar, hoja) => {
      const id = telaId[`${t.tela}|${t.color}`];
      const cuantos = Math.max(1, Math.ceil(t.metros / 60));
      const res = [];
      for (let r = 0; r < cuantos; r++) {
        const metraje = Math.round(entre(55, 75) * 100) / 100;
        const usados = r === cuantos - 1 ? Math.round((t.metros - 0 - res.reduce((s, x) => s + x.usados, 0)) * 100) / 100 : Math.min(metraje, Math.round((t.metros / cuantos) * 100) / 100);
        const rollo = await p.rolloSinOc.create({ data: { telaId: id, metraje: D(Math.max(metraje, usados)), observacion: MARCA, solicitadoPorId: ADMIN, solicitadoEn: hora(dia, 6, 5) } });
        await p.escaneoRollo.create({ data: { telaId: id, rolloSinOcId: rollo.id, usuarioId: ADMIN, codigo: `NB-SOC:${rollo.id}`, escaneadoEn: hora(dia, 6, 10) } });
        const antes = Math.max(metraje, usados);
        const quedan = Math.round((antes - usados) * 100) / 100;
        await p.salidaRollo.create({
          data: {
            rolloSinOcId: rollo.id, ordenTrabajoId: ot.id, ordenCorteId: hoja?.id ?? null, metrosAntes: D(antes), sacadoPorId: SALA, sacadoEn: masMin(iniExt, 5 + r),
            ...(cerrar ? { gastoTodo: quedan <= 0, metrosUsados: D(usados), metrosQuedan: D(Math.max(0, quedan)), cerradoPorId: SALA, cerradoEn: masMin(finTiq, 5) } : {}),
            ...(t.fuera ? { fueraDeOrden: true, autorizaNombre: 'Admin Cortes (PRUEBA)', autorizaCedula: 'PRUEBA-CC-01', autorizaMotivo: 'Faltó tela de la ficha, se completa con otra (PRUEBA)' } : {}),
          },
        });
        res.push({ id: rollo.id, usados });
      }
      return res;
    };

    if (enProceso) {
      for (const t of tendidos) await usarRollos({ ...t, metros: 60 }, false, null);
      console.log(`${op} en proceso`);
      continue;
    }

    const todas = [...tendidos];
    if (fuera) {
      const capas = trazos.map((_, i) => (i === 0 ? ent(4, 8) : null));
      const extendidos = capas[0] * trazos[0].largo;
      todas.push({ ...TELAS[fuera], capas, extendidos, retazo: 0.4, sesgo: null, metros: Math.round((extendidos + 0.4) * 100) / 100, tallas: Object.fromEntries(tallasOrden.map((t) => [t, Math.round((capas[0] * sumaProp * prop[t]) / sumaProp)])), fuera: true });
    }
    const hoja = await p.ordenCorte.create({
      data: {
        fecha: new Date(`${dia}T00:00:00Z`), referencia: todas[0].tela, op, ordenTrabajoId: ot.id,
        tela: [...new Set(todas.map((t) => t.tela))].join(', '), color: todas.map((t) => t.color).join(', '),
        descripcion: `${prenda} (DATOS DE PRUEBA)`, observaciones: MARCA,
        lotesDiferentes: !!fuera, autorizadoPor: fuera ? 'Admin Cortes (PRUEBA)' : null,
        creadoPorId: SALA, creadoEn: masMin(finTiq, 8),
        tiempoSegundos: Math.round((finTiq - ini) / 1000),
        cortadores: { create: [...new Set([trazador, ...ext, ...cort, ...tiq].map((c) => c.id))].map((cortadorId) => ({ cortadorId })) },
        trazos: { create: trazos.map((t) => ({ numero: t.numero, largo: D(t.largo) })) },
        colores: { create: todas.map((t, i) => ({ posicion: i + 1, tela: t.tela, color: t.color, tallas: t.tallas })) },
      },
    });
    for (const [i, t] of todas.entries()) {
      const rollos = await usarRollos(t, true, hoja);
      await p.ordenCorteTendido.create({
        data: {
          ordenCorteId: hoja.id, posicion: i + 1, tela: t.tela, color: t.color, metros: D(t.metros), capas: t.capas,
          retazo: D(t.retazo), sesgo: t.sesgo == null ? null : D(t.sesgo),
          rollos: { create: rollos.map((r, j) => ({ posicion: j + 1, rolloSinOcId: r.id })) },
        },
      });
    }
    console.log(`${op} finalizada · ${totalPrendas} prendas · ${todas.length} telas${fuera ? ' (con rollo fuera de la orden)' : ''}`);
  }
}

const accion = process.argv[2];
(accion === 'borrar' ? borrar() : accion === 'crear' ? crear() : Promise.reject(new Error('Usa: crear | borrar')))
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => p.$disconnect());
