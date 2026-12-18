// Carga el inventario de telas del Drive ("INVENTARIO 2025.xlsx", hoja "Inventario tela abril 2022")
// a la base del .env (DATABASE_URL): crea las telas (referencia + color) con su material, subtipo y uso,
// e importa cada fila como un movimiento sin QR (entrada, salida, muestra, reposición, devolución, ajuste).
//
//   node scripts/importar-inventario-drive.cjs "C:\ruta\INVENTARIO 2025.xlsx" --probar   (solo muestra el resumen)
//   node scripts/importar-inventario-drive.cjs "C:\ruta\INVENTARIO 2025.xlsx"            (carga)
//
// Se puede volver a correr: antes de cargar borra los movimientos que vinieron del Drive (origen DRIVE)
// y los vuelve a crear; las telas existentes se reutilizan (no se duplican).
require('dotenv').config();
const ExcelJS = require('exceljs');
const { PrismaClient, Prisma } = require('@prisma/client');

const HOJA = 'Inventario tela abril 2022';
const [archivo, ...banderas] = process.argv.slice(2);
const PROBAR = banderas.includes('--probar');
if (!archivo) {
  console.error('Uso: node scripts/importar-inventario-drive.cjs "<archivo.xlsx>" [--probar]');
  process.exit(1);
}

// ---------- lectura de celdas ----------
function valor(celda) {
  let v = celda?.value;
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    if ('result' in v) v = v.result; // fórmula
    else if ('richText' in v) v = v.richText.map((t) => t.text).join('');
    else if ('text' in v) v = v.text; // hipervínculo
    else if ('error' in v) v = null;
  }
  return v ?? null;
}
const texto = (v) => (v === null || v === undefined ? '' : v instanceof Date ? (isNaN(v) ? '' : v.toISOString().slice(0, 10)) : String(v)).replace(/\s+/g, ' ').trim();
function numero(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let t = String(v).replace(/[$\s]/g, '');
  if (!t || t === '-') return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
function fecha(v) {
  if (v instanceof Date && !isNaN(v)) return new Date(Date.UTC(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate()));
  if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
  const m = texto(v).match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (m) {
    const anio = Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3]);
    const d = new Date(Date.UTC(anio, Number(m[2]) - 1, Number(m[1])));
    return isNaN(d) ? null : d;
  }
  return null;
}
// Igual que normalizarColor (src/lib/reglas.js): "OFF WHITE" → "Off White".
function normalizarColor(color) {
  const limpio = String(color ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  return limpio ? limpio.replace(/(^|\s)(\p{L})/gu, (m) => m.toUpperCase()) : null;
}
const sinTildes = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const TIPOS = {
  ENTRADA: 'ENTRADA',
  SALIDA: 'SALIDA_CORTE',
  MUESTRA: 'MUESTRA',
  MUESTRAS: 'MUESTRA',
  REPOSICION: 'REPOSICION',
  DEVOLUCION: 'DEVOLUCION',
  INVENTARIO: 'AJUSTE',
  INVENTAIO: 'AJUSTE',
};
const MATERIALES = { PLANO: 'PLANO', PUNTO: 'PUNTO', INDIGO: 'INDIGO' };

async function main() {
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.readFile(archivo);
  const hoja = libro.getWorksheet(HOJA);
  if (!hoja) throw new Error(`El archivo no tiene la hoja "${HOJA}". Hojas: ${libro.worksheets.map((h) => h.name).join(', ')}`);

  // Columnas por su título (fila 1), por si cambian de lugar.
  const titulos = {};
  hoja.getRow(1).eachCell((c, col) => {
    const t = sinTildes(texto(valor(c))).toUpperCase();
    if (t && !(t in titulos)) titulos[t] = col;
  });
  const col = (nombre, porDefecto) => titulos[nombre] ?? porDefecto;
  const C = {
    fecha: col('FECHA', 1), uso: col('USO', 2), anio: col('ANO', 3), material: col('MATERIAL', 4), subtipo: col('SUB TIPO', 5),
    tela: col('TELA', 6), color: col('COLOR', 7), rollos: col('# ROLLOS', 8), metros: col('METROS', 9), ubicacion: col('UBICACION', 11),
    mxr: col('METROS X ROLO', 12), precio: col('$/METRO', 13), fechaMov: col('FECHA MOVIMIENTO/ INVENTARIO', 15),
    mov: col('MOVIMIENTO', 16), op: col('OP', 17), factura: col('FACTURA', 18),
  };

  const filas = [];
  const avisos = { sinTela: 0, sinMetros: 0, sinFecha: 0, tipoDesconocido: {} };
  hoja.eachRow({ includeEmpty: false }, (fila, n) => {
    if (n === 1) return;
    const v = (k) => valor(fila.getCell(C[k]));
    const tela = texto(v('tela')).toUpperCase();
    const metros = numero(v('metros'));
    if (!tela && metros === null) return; // fila vacía
    if (!tela) return void avisos.sinTela++;
    if (metros === null || Math.abs(metros) < 0.005) return void avisos.sinMetros++;
    const movTxt = sinTildes(texto(v('mov'))).toUpperCase();
    let tipo = TIPOS[movTxt];
    if (!tipo) {
      avisos.tipoDesconocido[movTxt || '(vacío)'] = (avisos.tipoDesconocido[movTxt || '(vacío)'] ?? 0) + 1;
      tipo = metros > 0 ? 'ENTRADA' : 'AJUSTE';
    }
    const fechaLote = fecha(v('fecha'));
    let fechaMov = fecha(v('fechaMov')) ?? fechaLote;
    if (!fechaMov) {
      avisos.sinFecha++;
      fechaMov = new Date(Date.UTC(2022, 3, 26)); // inventario de abril de 2022
    }
    const anio = numero(v('anio'));
    filas.push({
      n,
      tela,
      color: normalizarColor(texto(v('color'))),
      tipo,
      metros: Math.round(metros * 100) / 100,
      fecha: fechaMov,
      fechaLote,
      anioLote: anio && anio > 1990 && anio < 2100 ? Math.round(anio) : fechaLote?.getUTCFullYear() ?? null,
      rollos: (() => { const r = numero(v('rollos')); return r && r > 0 && r < 1000 ? Math.round(r) : null; })(),
      metrosPorRollo: texto(v('mxr')).slice(0, 400) || null,
      ubicacion: texto(v('ubicacion')).toUpperCase().slice(0, 60) || null,
      precioMetro: numero(v('precio')),
      op: texto(v('op')).slice(0, 30) || null,
      factura: texto(v('factura')).slice(0, 60) || null,
      uso: texto(v('uso')).toUpperCase().slice(0, 200) || null,
      material: MATERIALES[sinTildes(texto(v('material'))).toUpperCase()] ?? null,
      subtipo: texto(v('subtipo')).toUpperCase().slice(0, 80) || null,
      motivo: tipo === 'AJUSTE' && !TIPOS[movTxt] ? `Sin tipo de movimiento en el Drive (${movTxt || 'vacío'})` : null,
    });
  });

  // Telas (referencia + color) con sus datos más recientes y su saldo.
  const telas = new Map();
  for (const f of filas) {
    const clave = `${f.tela}|${f.color ?? ''}`;
    const t = telas.get(clave) ?? { referencia: f.tela, color: f.color, saldo: 0, valor: 0, material: null, subtipo: null, uso: null, ultima: 0 };
    t.saldo += f.metros;
    t.valor += f.metros * (f.precioMetro ?? 0);
    const cuando = f.fecha.getTime();
    if (cuando >= t.ultima) {
      t.ultima = cuando;
      t.material = f.material ?? t.material;
      t.subtipo = f.subtipo ?? t.subtipo;
      t.uso = f.uso ?? t.uso;
    } else {
      t.material ??= f.material;
      t.subtipo ??= f.subtipo;
      t.uso ??= f.uso;
    }
    telas.set(clave, t);
  }
  // Nombre (categoría) de la tela: la referencia sin el color al final ("ALGODON DUMESA BLANCO" → "ALGODON DUMESA").
  for (const t of telas.values()) {
    const ref = t.referencia;
    const colorMay = sinTildes(t.color ?? '').toUpperCase();
    let base = ref;
    if (colorMay && sinTildes(ref).toUpperCase().endsWith(colorMay)) base = ref.slice(0, ref.length - colorMay.length);
    base = base.replace(/[\s\-–_/.,]+$/, '').trim();
    t.nombre = (base || ref).slice(0, 150);
  }

  const conSaldo = [...telas.values()].filter((t) => t.saldo > 0.005);
  const porTipo = {};
  for (const f of filas) porTipo[f.tipo] = (porTipo[f.tipo] ?? 0) + 1;
  console.log(`Filas con movimiento: ${filas.length}`);
  console.log('Por tipo:', porTipo);
  console.log(`Telas (referencia + color): ${telas.size} · con saldo: ${conSaldo.length}`);
  console.log(`Saldo total: ${Math.round(conSaldo.reduce((a, t) => a + t.saldo, 0) * 100) / 100} m · valor: $${Math.round(conSaldo.reduce((a, t) => a + t.valor, 0)).toLocaleString('es-CO')}`);
  console.log(`Categorías (nombres): ${new Set([...telas.values()].map((t) => t.nombre)).size}`);
  console.log('Avisos:', avisos);
  const negativos = [...telas.values()].filter((t) => t.saldo < -0.005);
  if (negativos.length) console.log('Telas con saldo negativo en el Drive:', negativos.map((t) => `${t.referencia} ${t.color ?? ''} (${Math.round(t.saldo * 100) / 100})`).join('; '));
  if (PROBAR) {
    console.log('\n(--probar: no se cambió nada en la base)');
    return;
  }

  const prisma = new PrismaClient();
  try {
    const existentes = await prisma.tela.findMany({ select: { id: true, referencia: true, color: true } });
    const ids = new Map(existentes.map((t) => [`${t.referencia}|${t.color ?? ''}`, t.id]));
    let creadas = 0;
    let actualizadas = 0;
    for (const [clave, t] of telas) {
      const datos = { material: t.material, subtipo: t.subtipo, uso: t.uso };
      if (ids.has(clave)) {
        await prisma.tela.update({ where: { id: ids.get(clave) }, data: datos });
        actualizadas++;
      } else {
        const nueva = await prisma.tela.create({
          data: { referencia: t.referencia, nombre: t.nombre, color: t.color, activa: t.saldo > 0.005, ...datos },
        });
        ids.set(clave, nueva.id);
        creadas++;
      }
    }
    console.log(`Telas creadas: ${creadas} · actualizadas: ${actualizadas}`);

    const borrados = await prisma.movimientoTela.deleteMany({ where: { origen: 'DRIVE' } });
    if (borrados.count) console.log(`Movimientos del Drive anteriores borrados: ${borrados.count}`);
    const D = (v) => (v === null ? null : new Prisma.Decimal(Math.round(v * 100) / 100));
    for (let i = 0; i < filas.length; i += 1000) {
      await prisma.movimientoTela.createMany({
        data: filas.slice(i, i + 1000).map((f) => ({
          telaId: ids.get(`${f.tela}|${f.color ?? ''}`),
          tipo: f.tipo,
          metros: D(f.metros),
          fecha: f.fecha,
          op: f.op,
          factura: f.factura,
          rollos: f.rollos,
          metrosPorRollo: f.metrosPorRollo,
          ubicacion: f.ubicacion,
          precioMetro: D(f.precioMetro),
          fechaLote: f.fechaLote,
          anioLote: f.anioLote,
          uso: f.uso,
          motivo: f.motivo,
          origen: 'DRIVE',
          filaDrive: f.n,
        })),
      });
      process.stdout.write(`\rMovimientos cargados: ${Math.min(i + 1000, filas.length)} de ${filas.length}`);
    }
    console.log('\nListo.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error('ERROR:', e.message);
  process.exit(1);
});
