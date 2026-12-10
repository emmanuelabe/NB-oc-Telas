// Reporte de llegadas de telas: los rollos que llegaron en una semana, un mes o un rango de fechas
// (según la fecha de llegada de la verificación), con su pedido, proveedor, tela, precio y cómo
// están hoy (en bodega, en corte o agotados). Se ve en pantalla y se descarga en Excel.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { prisma } from '@/lib/prisma';
import { aFechaDB, deFechaDB, esFechaValida, fechaHoy, formatoFechaHora, idRollo, MOTIVOS_DEVOLUCION, ESTADOS_ORDEN } from '@/lib/formato';
import { redondear } from '@/lib/reglas';
import { SALIDAS_PARA_SALDO, saldoDe } from '@/modules/salidas-rollo/saldo';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const dia = (texto) => new Date(`${texto}T00:00:00.000Z`);
const sumarDias = (texto, n) => deFechaDB(new Date(dia(texto).getTime() + n * 86400000));
const fechaLarga = (texto) => {
  const [a, m, d] = texto.split('-').map(Number);
  return `${d} de ${MESES[m - 1]} de ${a}`;
};

/** Número de semana del año (ISO 8601: la semana empieza el lunes). */
export function semanaDelAno(texto) {
  const f = dia(texto);
  const jueves = new Date(f.getTime() + (3 - ((f.getUTCDay() + 6) % 7)) * 86400000);
  const inicio = new Date(Date.UTC(jueves.getUTCFullYear(), 0, 1));
  return Math.ceil(((jueves - inicio) / 86400000 + 1) / 7);
}

const lunesDe = (texto) => sumarDias(texto, -((dia(texto).getUTCDay() + 6) % 7));
const ultimoDiaDelMes = (mes) => {
  const [a, m] = mes.split('-').map(Number);
  return deFechaDB(new Date(Date.UTC(a, m, 0)));
};
const nombreMes = (mes) => {
  const [a, m] = mes.split('-').map(Number);
  return `${MESES[m - 1][0].toUpperCase()}${MESES[m - 1].slice(1)} de ${a}`;
};

/**
 * Periodo del reporte: fecha de llegada desde / hasta ("AAAA-MM-DD"). Por defecto, esta semana
 * (de lunes a domingo). También acepta tipo=semana&fecha=… y tipo=mes&mes=AAAA-MM.
 * Devuelve { desde, hasta, tipo, titulo }: tipo es "semana" o "mes" si las fechas son justo una
 * semana (de lunes a domingo) o un mes completo, y "rango" si no.
 */
export function leerPeriodo(params = {}) {
  const texto = (v) => (typeof v === 'string' ? v.trim() : '');
  const hoy = fechaHoy();
  let desde;
  let hasta;
  if (esFechaValida(texto(params.desde)) || esFechaValida(texto(params.hasta))) {
    desde = esFechaValida(texto(params.desde)) ? texto(params.desde) : texto(params.hasta);
    hasta = esFechaValida(texto(params.hasta)) ? texto(params.hasta) : texto(params.desde);
    if (desde > hasta) [desde, hasta] = [hasta, desde];
  } else if (texto(params.tipo) === 'mes' && /^\d{4}-(0[1-9]|1[0-2])$/.test(texto(params.mes))) {
    desde = `${texto(params.mes)}-01`;
    hasta = ultimoDiaDelMes(texto(params.mes));
  } else {
    desde = lunesDe(esFechaValida(texto(params.fecha)) ? texto(params.fecha) : hoy);
    hasta = sumarDias(desde, 6);
  }
  const rango = `del ${fechaLarga(desde)} al ${fechaLarga(hasta)}`;
  if (lunesDe(desde) === desde && sumarDias(desde, 6) === hasta) {
    return { desde, hasta, tipo: 'semana', titulo: `Semana ${semanaDelAno(desde)}: ${rango}` };
  }
  if (desde.endsWith('-01') && hasta === ultimoDiaDelMes(desde.slice(0, 7))) {
    return { desde, hasta, tipo: 'mes', titulo: nombreMes(desde.slice(0, 7)) };
  }
  return { desde, hasta, tipo: 'rango', titulo: `${rango[0].toUpperCase()}${rango.slice(1)}` };
}

/** Atajos de fechas para el reporte: esta semana, la pasada, este mes y el pasado. */
export function atajosPeriodo() {
  const hoy = fechaHoy();
  const lunes = lunesDe(hoy);
  const mes = hoy.slice(0, 7);
  const [a, m] = mes.split('-').map(Number);
  const mesPasado = m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`;
  return [
    { texto: 'Esta semana', desde: lunes, hasta: sumarDias(lunes, 6) },
    { texto: 'Semana pasada', desde: sumarDias(lunes, -7), hasta: sumarDias(lunes, -1) },
    { texto: 'Este mes', desde: `${mes}-01`, hasta: ultimoDiaDelMes(mes) },
    { texto: 'Mes pasado', desde: `${mesPasado}-01`, hasta: ultimoDiaDelMes(mesPasado) },
  ];
}

/** Estado de un rollo hoy: devuelto, por escanear, en bodega, en corte o agotado, con sus metros. */
function estadoHoy(r, devuelto) {
  if (devuelto) return { estado: 'Devuelto al proveedor', metrosHoy: null };
  const ultima = r.salidas[r.salidas.length - 1] ?? null;
  const saldo = saldoDe(r.metraje, ultima);
  if (ultima && !ultima.cerradoEn) return { estado: 'En corte', metrosHoy: saldo };
  if (ultima && (saldo ?? 0) <= 0) return { estado: 'Agotado', metrosHoy: 0 };
  return { estado: r.registro ? 'En bodega' : 'Por escanear', metrosHoy: saldo };
}

/**
 * Datos del reporte: { periodo, rollos, telas, totales }
 * - rollos: una fila por rollo que llegó (aceptado o devuelto)
 * - telas: una fila por tela de cada pedido (lo pedido contra lo que llegó)
 */
export async function reporteLlegadas(periodo, { proveedorId = null } = {}) {
  const recepciones = await prisma.recepcion.findMany({
    where: {
      fechaLlegada: { gte: aFechaDB(periodo.desde), lte: aFechaDB(periodo.hasta) },
      ...(proveedorId ? { orden: { proveedorId } } : {}),
    },
    orderBy: [{ fechaLlegada: 'asc' }, { id: 'asc' }],
    select: {
      fechaLlegada: true,
      verificador: { select: { nombre: true } },
      orden: { select: { id: true, numero: true, estado: true, proveedor: { select: { nombre: true } } } },
      detalles: {
        orderBy: { id: 'asc' },
        select: {
          resultado: true,
          motivoDevolucion: true,
          detalleDevolucion: true,
          ordenDetalle: {
            select: {
              metraje: true,
              precioUnitario: true,
              composicion: true,
              ancho: true,
              tela: { select: { referencia: true, nombre: true, color: true } },
            },
          },
          rollos: {
            orderBy: { numero: 'asc' },
            select: {
              id: true,
              numero: true,
              metraje: true,
              devuelto: true,
              motivoDevolucion: true,
              registro: { select: { id: true } },
              salidas: SALIDAS_PARA_SALDO,
            },
          },
        },
      },
    },
  });

  const rollos = [];
  const telas = [];
  for (const rec of recepciones) {
    const fecha = deFechaDB(rec.fechaLlegada);
    const base = {
      fecha,
      semana: semanaDelAno(fecha),
      pedido: rec.orden.numero,
      pedidoId: rec.orden.id,
      estadoPedido: ESTADOS_ORDEN[rec.orden.estado] ?? rec.orden.estado,
      proveedor: rec.orden.proveedor.nombre,
      recibio: rec.verificador.nombre,
    };
    for (const d of rec.detalles) {
      const od = d.ordenDetalle;
      const precio = Number(od.precioUnitario);
      const telaDevuelta = d.resultado === 'DEVUELTA';
      const motivoTela = telaDevuelta
        ? [MOTIVOS_DEVOLUCION[d.motivoDevolucion] ?? d.motivoDevolucion, d.detalleDevolucion].filter(Boolean).join(': ')
        : '';
      const tela = {
        referencia: od.tela.referencia,
        tela: od.tela.nombre,
        color: od.tela.color ?? '',
        composicion: od.composicion ?? '',
        ancho: od.ancho === null ? null : Number(od.ancho),
        precio,
      };
      let aceptados = 0;
      let devueltos = 0;
      let metrosAceptados = 0;
      for (const r of d.rollos) {
        const devuelto = telaDevuelta || r.devuelto;
        const metros = Number(r.metraje);
        if (devuelto) devueltos++;
        else {
          aceptados++;
          metrosAceptados += metros;
        }
        rollos.push({
          ...base,
          ...tela,
          codigo: idRollo(r.id),
          rollo: `${r.numero} de ${d.rollos.length}`,
          metros,
          valor: redondear(metros * precio),
          resultado: devuelto ? 'Devuelto' : 'Aceptado',
          motivo: devuelto ? r.motivoDevolucion || motivoTela : '',
          ...estadoHoy(r, devuelto),
        });
      }
      const metrosPedidos = Number(od.metraje);
      telas.push({
        ...base,
        ...tela,
        resultado: telaDevuelta ? 'Devuelta' : devueltos ? 'Aceptada con rollos devueltos' : 'Aceptada',
        motivo: motivoTela,
        metrosPedidos,
        metrosAceptados: redondear(metrosAceptados),
        aceptados,
        devueltos,
        valorPedido: redondear(metrosPedidos * precio),
        valorRecibido: redondear(metrosAceptados * precio),
      });
    }
  }

  const suma = (lista, campo) => redondear(lista.reduce((s, x) => s + (x[campo] ?? 0), 0));
  const totales = {
    pedidos: new Set(telas.map((t) => t.pedidoId)).size,
    rollosAceptados: suma(telas, 'aceptados'),
    rollosDevueltos: suma(telas, 'devueltos'),
    metrosPedidos: suma(telas, 'metrosPedidos'),
    metrosAceptados: suma(telas, 'metrosAceptados'),
    valorPedido: suma(telas, 'valorPedido'),
    valorRecibido: suma(telas, 'valorRecibido'),
  };
  return { periodo, rollos, telas, totales };
}

// ---------- Excel ----------

const ROSA = 'FFEC008B';
const GRIS = 'FF6B6B6B';
const MONEDA = '"$"#,##0';
const METROS = '#,##0.00';
// Datos de la empresa que van arriba de cada hoja.
const EMPRESA = { nombre: 'DUMESA S.A.', nit: 'NIT 800.178.040', marca: 'Confección de ropa para niñas · Marca Nauty Blue' };
const FILA_ENCABEZADO = 8; // fila de los títulos de las columnas (arriba va el encabezado de la empresa)

/**
 * Hoja con el encabezado de la empresa (logo, nombre, NIT, título del reporte y periodo),
 * los títulos de las columnas con filtro, las filas y una fila de totales. Lista para imprimir.
 */
function agregarHoja(libro, { nombre, logo, titulo, periodoTxt, detalleTxt, columnas, filas, totales }) {
  const hoja = libro.addWorksheet(nombre, {
    views: [{ state: 'frozen', ySplit: FILA_ENCABEZADO, showGridLines: false }],
    pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.3, footer: 0.3 } },
    headerFooter: { oddFooter: `&L&8${EMPRESA.nombre} · ${titulo}&R&8Página &P de &N` },
  });
  hoja.pageSetup.printTitlesRow = `${FILA_ENCABEZADO}:${FILA_ENCABEZADO}`;
  // Ancho de cada columna: el que se pidió, o más si el texto (o una palabra del título) es más largo.
  const ancho = (c) => {
    const textos = filas.map((f) => f[c.clave]).filter((v) => typeof v === 'string').map((v) => v.length + 2);
    const palabras = c.titulo.split(' ').map((p) => p.length + 4); // + el botón del filtro
    return Math.min(42, Math.max(c.ancho ?? 14, ...textos, ...palabras));
  };
  hoja.columns = columnas.map((c) => ({ key: c.clave, width: ancho(c), style: c.formato ? { numFmt: c.formato } : {} }));

  // Encabezado: logo de Nauty Blue, datos de Dumesa, título y periodo del reporte.
  hoja.getRow(1).height = 40;
  if (logo !== undefined) hoja.addImage(logo, { tl: { col: 0, row: 0.15 }, ext: { width: 170, height: 40 }, editAs: 'absolute' });
  const ultima = columnas.length;
  const linea = (fila, valor, font, alto) => {
    hoja.mergeCells(fila, 1, fila, ultima);
    const celda = hoja.getCell(fila, 1);
    celda.value = valor;
    celda.font = font;
    celda.alignment = { vertical: 'middle' };
    if (alto) hoja.getRow(fila).height = alto;
  };
  linea(2, EMPRESA.nombre, { bold: true, size: 16, color: { argb: ROSA } }, 22);
  linea(3, `${EMPRESA.nit} · ${EMPRESA.marca}`, { size: 10, color: { argb: GRIS } });
  linea(5, `Reporte de llegadas ${periodoTxt}`, { bold: true, size: 13 }, 20);
  linea(6, detalleTxt, { size: 10, color: { argb: GRIS } });
  for (let c = 1; c <= ultima; c++) hoja.getCell(4, c).border = { bottom: { style: 'medium', color: { argb: ROSA } } };

  const encabezado = hoja.getRow(FILA_ENCABEZADO);
  encabezado.values = columnas.map((c) => c.titulo);
  encabezado.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  encabezado.alignment = { vertical: 'middle', wrapText: true };
  encabezado.height = 32;
  encabezado.eachCell((celda) => {
    celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ROSA } };
  });
  const borde = { bottom: { style: 'hair', color: { argb: 'FFE0E0E0' } } };
  filas.forEach((f, i) => {
    const fila = hoja.addRow(columnas.map((c) => f[c.clave] ?? null));
    fila.eachCell({ includeEmpty: true }, (celda) => {
      celda.border = borde;
      if (i % 2) celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFDF0F7' } };
    });
    if (f.resultado === 'Devuelto' || f.resultado === 'Devuelta') fila.font = { color: { argb: 'FFB3261E' } };
  });
  if (filas.length) {
    hoja.autoFilter = { from: { row: FILA_ENCABEZADO, column: 1 }, to: { row: FILA_ENCABEZADO + filas.length, column: ultima } };
    const fila = hoja.addRow(columnas.map((c, i) => (i === 0 ? 'Total' : totales[c.clave] ?? null)));
    fila.font = { bold: true };
    fila.eachCell({ includeEmpty: true }, (celda) => {
      celda.border = { top: { style: 'thin', color: { argb: ROSA } } };
    });
  } else {
    hoja.addRow(['No llegaron pedidos en este periodo.']);
  }
  return hoja;
}

/** Libro de Excel del reporte (Buffer): hoja 'Rollos' (uno por fila) y 'Resumen por pedido'. */
export async function excelLlegadas({ periodo, rollos, telas, totales }, proveedor = '') {
  const libro = new ExcelJS.Workbook();
  libro.creator = EMPRESA.nombre;
  libro.created = new Date();
  let logo;
  try {
    logo = libro.addImage({ buffer: await readFile(path.join(process.cwd(), 'public', 'marca', 'logo.png')), extension: 'png' });
  } catch {
    logo = undefined; // sin logo, el reporte sale igual
  }
  const periodoTxt = `del ${fechaLarga(periodo.desde)} al ${fechaLarga(periodo.hasta)}`;
  const tipoTxt = periodo.tipo === 'semana' ? `Semana ${semanaDelAno(periodo.desde)} del año` : periodo.tipo === 'mes' ? periodo.titulo : 'Rango de fechas';
  const detalle = (hoja) => [hoja, tipoTxt, `Proveedor: ${proveedor || 'todos'}`, `Generado el ${formatoFechaHora(new Date())}`].join('  ·  ');
  const comun = { logo, periodoTxt };
  const comoFecha = (f) => ({ ...f, fecha: dia(f.fecha) });

  agregarHoja(libro, {
    nombre: 'Rollos',
    titulo: 'Rollos que llegaron',
    detalleTxt: detalle('Rollos que llegaron'),
    ...comun,
    columnas: [
      { clave: 'fecha', titulo: 'Fecha de llegada', ancho: 12, formato: 'dd/mm/yyyy' },
      { clave: 'semana', titulo: 'Semana', ancho: 8 },
      { clave: 'pedido', titulo: 'Pedido (OC)', ancho: 12 },
      { clave: 'proveedor', titulo: 'Proveedor', ancho: 20 },
      { clave: 'referencia', titulo: 'Referencia', ancho: 14 },
      { clave: 'tela', titulo: 'Tela', ancho: 16 },
      { clave: 'color', titulo: 'Color', ancho: 12 },
      { clave: 'composicion', titulo: 'Composición', ancho: 16 },
      { clave: 'ancho', titulo: 'Ancho (m)', ancho: 9, formato: METROS },
      { clave: 'codigo', titulo: 'ID rollo', ancho: 10 },
      { clave: 'rollo', titulo: 'Rollo', ancho: 9 },
      { clave: 'metros', titulo: 'Metros', ancho: 10, formato: METROS },
      { clave: 'precio', titulo: 'Precio por metro', ancho: 13, formato: MONEDA },
      { clave: 'valor', titulo: 'Valor del rollo', ancho: 14, formato: MONEDA },
      { clave: 'resultado', titulo: 'Resultado', ancho: 11 },
      { clave: 'motivo', titulo: 'Motivo de devolución', ancho: 22 },
      { clave: 'recibio', titulo: 'Recibió', ancho: 16 },
      { clave: 'estado', titulo: 'Estado hoy', ancho: 16 },
      { clave: 'metrosHoy', titulo: 'Metros hoy', ancho: 10, formato: METROS },
    ],
    filas: rollos.map(comoFecha),
    totales: {
      metros: redondear(rollos.reduce((s, r) => s + r.metros, 0)),
      valor: redondear(rollos.reduce((s, r) => s + r.valor, 0)),
      metrosHoy: redondear(rollos.reduce((s, r) => s + (r.metrosHoy ?? 0), 0)),
    },
  });

  agregarHoja(libro, {
    nombre: 'Resumen por pedido',
    titulo: 'Resumen por pedido y tela',
    detalleTxt: detalle('Resumen por pedido y tela'),
    ...comun,
    columnas: [
      { clave: 'fecha', titulo: 'Fecha de llegada', ancho: 12, formato: 'dd/mm/yyyy' },
      { clave: 'pedido', titulo: 'Pedido (OC)', ancho: 12 },
      { clave: 'proveedor', titulo: 'Proveedor', ancho: 20 },
      { clave: 'estadoPedido', titulo: 'Estado del pedido', ancho: 16 },
      { clave: 'referencia', titulo: 'Referencia', ancho: 14 },
      { clave: 'color', titulo: 'Color', ancho: 12 },
      { clave: 'precio', titulo: 'Precio por metro', ancho: 13, formato: MONEDA },
      { clave: 'metrosPedidos', titulo: 'Metros pedidos', ancho: 11, formato: METROS },
      { clave: 'metrosAceptados', titulo: 'Metros recibidos', ancho: 11, formato: METROS },
      { clave: 'aceptados', titulo: 'Rollos aceptados', ancho: 10 },
      { clave: 'devueltos', titulo: 'Rollos devueltos', ancho: 10 },
      { clave: 'valorPedido', titulo: 'Valor pedido', ancho: 14, formato: MONEDA },
      { clave: 'valorRecibido', titulo: 'Valor recibido', ancho: 14, formato: MONEDA },
      { clave: 'resultado', titulo: 'Resultado', ancho: 20 },
      { clave: 'motivo', titulo: 'Motivo de devolución', ancho: 22 },
      { clave: 'recibio', titulo: 'Recibió', ancho: 16 },
    ],
    filas: telas.map(comoFecha),
    totales: {
      metrosPedidos: totales.metrosPedidos,
      metrosAceptados: totales.metrosAceptados,
      aceptados: totales.rollosAceptados,
      devueltos: totales.rollosDevueltos,
      valorPedido: totales.valorPedido,
      valorRecibido: totales.valorRecibido,
    },
  });

  return Buffer.from(await libro.xlsx.writeBuffer());
}

/** Nombre del archivo, ej. "llegadas-2026-12-07-a-2026-12-13.xlsx". */
export const nombreArchivo = (periodo) => `llegadas-${periodo.desde}-a-${periodo.hasta}.xlsx`;
