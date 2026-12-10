// Reporte de llegadas de telas: los rollos que llegaron en una semana, un mes o un rango de fechas
// (según la fecha de llegada de la verificación), con su pedido, proveedor, tela, precio y cómo
// están hoy (en bodega, en corte o agotados). Se ve en pantalla y se descarga en Excel o en PDF.
import { prisma } from '@/lib/prisma';
import { aFechaDB, deFechaDB, esFechaValida, fechaHoy, formatoFechaHora, idRollo, MOTIVOS_DEVOLUCION, ESTADOS_ORDEN } from '@/lib/formato';
import { redondear } from '@/lib/reglas';
import { SALIDAS_PARA_SALDO, saldoDe } from '@/modules/salidas-rollo/saldo';
import { lineas, MONEDA, METROS, ENTERO, FECHA } from './comun';
import { nuevoLibro, agregarHoja, bufferDeLibro } from './excel';
import { encabezadoPdf, tablaPdf, generarPdf } from './pdf';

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

// ---------- Descargas: Excel y PDF ----------

const NOMBRE_REPORTE = 'Reporte de llegadas de telas';

/**
 * Lo que traen las dos partes del reporte, con las mismas columnas en Excel y en PDF:
 * los rollos que llegaron (uno por fila) y el resumen por pedido y tela.
 */
function partesLlegadas({ periodo, rollos, telas, totales }, proveedor = '') {
  const rango = `del ${fechaLarga(periodo.desde)} al ${fechaLarga(periodo.hasta)}`;
  const datosTxt =
    periodo.tipo === 'semana'
      ? `Periodo: semana ${semanaDelAno(periodo.desde)} del año, ${rango}`
      : periodo.tipo === 'mes'
        ? `Periodo: mes de ${periodo.titulo.toLowerCase()}`
        : `Periodo: ${rango}`;
  const notaTxt = [`Proveedor: ${proveedor || 'todos'}`, `Generado el ${formatoFechaHora(new Date())}`].join('  ·  ');
  const comoFecha = (f) => ({ ...f, fecha: dia(f.fecha) });
  const conMetros = (v) => (v === null || v === undefined ? '' : `${String(v).replace('.', ',')} m`);
  // Detalle de la tela en una celda: referencia y color; abajo composición y ancho.
  const celdaTela = (f) => lineas(f.color ? `${f.referencia} · ${f.color}` : f.referencia, [f.composicion, f.ancho ? `ancho ${conMetros(f.ancho)}` : ''].filter(Boolean).join(' · '));
  const celdaPedido = (f, ...mas) => lineas(f.pedido, f.proveedor, ...mas);

  const partes = [
    {
      nombre: 'Rollos',
      titulo: 'Rollos que llegaron',
      contenidoTxt: 'Hoja 1 de 2 · Rollos de tela que llegaron, uno por fila',
      columnas: [
        { clave: 'fecha', titulo: 'Llegó', ancho: 10.5, formato: FECHA },
        { clave: 'pedido', titulo: 'Pedido (OC) · proveedor · recibió', ancho: 19, valor: (f) => celdaPedido(f, `Recibió: ${f.recibio}`) },
        { clave: 'referencia', titulo: 'Tela', ancho: 20, valor: celdaTela },
        { clave: 'codigo', titulo: 'Rollo', ancho: 9, fijo: true, valor: (f) => lineas(f.codigo, f.rollo) },
        { clave: 'metros', titulo: 'Metros', ancho: 8, formato: METROS },
        { clave: 'precio', titulo: 'Precio por metro', ancho: 9, formato: MONEDA },
        { clave: 'valor', titulo: 'Valor del rollo', ancho: 10.5, formato: MONEDA },
        { clave: 'resultado', titulo: 'Resultado', ancho: 11, valor: (f) => lineas(f.resultado, f.motivo) },
        { clave: 'estado', titulo: 'Cómo está hoy', ancho: 10 },
        { clave: 'metrosHoy', titulo: 'Metros hoy', ancho: 8, formato: METROS },
      ],
      filas: rollos.map(comoFecha),
      rojo: (f) => f.resultado === 'Devuelto',
      totales: {
        metros: redondear(rollos.reduce((s, r) => s + r.metros, 0)),
        valor: redondear(rollos.reduce((s, r) => s + r.valor, 0)),
        metrosHoy: redondear(rollos.reduce((s, r) => s + (r.metrosHoy ?? 0), 0)),
      },
    },
    {
      nombre: 'Resumen por pedido',
      titulo: 'Resumen por pedido y tela',
      contenidoTxt: 'Hoja 2 de 2 · Resumen por pedido (OC) y tela: lo pedido contra lo recibido',
      columnas: [
        { clave: 'fecha', titulo: 'Llegó', ancho: 10.5, formato: FECHA },
        { clave: 'pedido', titulo: 'Pedido (OC) · proveedor · estado', ancho: 19, valor: (f) => celdaPedido(f, f.estadoPedido, `Recibió: ${f.recibio}`) },
        { clave: 'referencia', titulo: 'Tela', ancho: 19, valor: celdaTela },
        { clave: 'precio', titulo: 'Precio por metro', ancho: 8.5, formato: MONEDA },
        { clave: 'metrosPedidos', titulo: 'Metros pedidos', ancho: 8, formato: METROS },
        { clave: 'metrosAceptados', titulo: 'Metros recibidos', ancho: 8, formato: METROS },
        { clave: 'aceptados', titulo: 'Rollos aceptados', ancho: 9, formato: ENTERO },
        { clave: 'devueltos', titulo: 'Rollos devueltos', ancho: 9, formato: ENTERO },
        { clave: 'valorPedido', titulo: 'Valor pedido', ancho: 10.5, formato: MONEDA },
        { clave: 'valorRecibido', titulo: 'Valor recibido', ancho: 10.5, formato: MONEDA },
        { clave: 'resultado', titulo: 'Resultado', ancho: 12, valor: (f) => lineas(f.resultado, f.motivo) },
      ],
      filas: telas.map(comoFecha),
      rojo: (f) => f.resultado === 'Devuelta',
      totales: {
        metrosPedidos: totales.metrosPedidos,
        metrosAceptados: totales.metrosAceptados,
        aceptados: totales.rollosAceptados,
        devueltos: totales.rollosDevueltos,
        valorPedido: totales.valorPedido,
        valorRecibido: totales.valorRecibido,
      },
    },
  ];
  return { asunto: `Telas que llegaron del ${periodo.desde} al ${periodo.hasta}`, datosTxt, notaTxt, partes };
}

const VACIO = 'No llegaron pedidos en este periodo.';

/** Libro de Excel del reporte (Buffer): hoja 'Rollos' (uno por fila) y 'Resumen por pedido'. */
export async function excelLlegadas(datos, proveedor = '') {
  const { asunto, datosTxt, notaTxt, partes } = partesLlegadas(datos, proveedor);
  const { libro, logo } = await nuevoLibro(NOMBRE_REPORTE, asunto);
  for (const p of partes) agregarHoja(libro, { ...p, logo, nombreReporte: NOMBRE_REPORTE, datosTxt, notaTxt, vacio: VACIO });
  return bufferDeLibro(libro);
}

/** El mismo reporte en PDF (Buffer), carta vertical: los rollos y, en otra página, el resumen. */
export async function pdfLlegadas(datos, proveedor = '') {
  const { asunto, datosTxt, notaTxt, partes } = partesLlegadas(datos, proveedor);
  const contenido = partes.flatMap((p, i) => [
    encabezadoPdf({
      nombreReporte: NOMBRE_REPORTE,
      contenidoTxt: p.contenidoTxt.replace(/^Hoja/, 'Parte'),
      datosTxt,
      notaTxt,
      saltoAntes: i > 0,
    }),
    tablaPdf({ ...p, vacio: VACIO }),
  ]);
  return generarPdf({ nombreReporte: NOMBRE_REPORTE, asunto, contenido });
}

/** Nombre del archivo, ej. "reporte-llegadas-telas-2026-12-07-a-2026-12-13.xlsx" (o .pdf). */
export const nombreArchivo = (periodo, extension = 'xlsx') => `reporte-llegadas-telas-${periodo.desde}-a-${periodo.hasta}.${extension}`;
