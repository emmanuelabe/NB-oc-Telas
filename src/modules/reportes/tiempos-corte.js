// Reporte de tiempos de corte: junta los tiempos que la sala ya registra en las órdenes de trabajo
// (tramos de cada persona en Trazo, Extendido, Corte y Tiqueteo) y los muestra de tres formas:
// - Por cortador: horas trabajadas en el periodo, por subproceso.
// - Por OP: cuánto tomó cada orden de trabajo y cuántos minutos-persona costó cada prenda.
// - Promedio por prenda: minutos-persona por prenda de cada subproceso (solo órdenes finalizadas).
// El periodo se escoge por la fecha (hora de Colombia) en que empezó cada tramo.
import { prisma } from '@/lib/prisma';
import { formatoFechaHora } from '@/lib/formato';
import { SUBPROCESOS, NOMBRE_SUBPROCESO, ESTADOS_TRABAJO, segundosPersona, resumenTiempos } from '@/lib/trabajo';
import { totalesPorTalla } from '@/lib/corte';
import { redondear } from '@/lib/reglas';
import { lineas, METROS, ENTERO } from './comun';
import { nuevoLibro, agregarHoja, bufferDeLibro } from './excel';
import { encabezadoPdf, tablaPdf, generarPdf } from './pdf';

const OFFSET_COLOMBIA = '-05:00';
/** Inicio del día "AAAA-MM-DD" en Colombia, como fecha real. */
const inicioDia = (texto) => new Date(`${texto}T00:00:00.000${OFFSET_COLOMBIA}`);
/** Día (en Colombia) de una fecha, como "AAAA-MM-DD". */
const diaColombia = (fecha) => new Date(new Date(fecha).getTime() - 5 * 3600 * 1000).toISOString().slice(0, 10);

const horas = (segundos) => redondear((segundos || 0) / 3600);
const minutos = (segundos) => redondear((segundos || 0) / 60);

/** Prendas de una orden: las cortadas en su hoja de corte; si no tiene hoja, las de la ficha. */
function prendasDe(orden) {
  if (orden.ordenCorte?.colores?.length) {
    const total = totalesPorTalla(orden.ordenCorte.colores).total;
    if (total > 0) return { prendas: total, origen: 'Cortadas' };
  }
  const deFicha = (Array.isArray(orden.tallas) ? orden.tallas : []).reduce((s, t) => s + (Number(t?.unidades) || 0), 0);
  return deFicha > 0 ? { prendas: deFicha, origen: 'Según ficha' } : { prendas: 0, origen: '' };
}

/**
 * Datos del reporte: { periodo, cortadores, ordenes, promedio, totales }
 * - cortadores: una fila por persona con sus horas en el periodo (por subproceso y en total)
 * - ordenes: una fila por OP con trabajo en el periodo (con sus tiempos completos)
 * - promedio: minutos-persona por prenda de cada subproceso (órdenes finalizadas con prendas)
 */
export async function reporteTiemposCorte(periodo, ahora = Date.now()) {
  const desde = inicioDia(periodo.desde);
  const hasta = new Date(inicioDia(periodo.hasta).getTime() + 24 * 3600 * 1000);

  // Tramos que empezaron en el periodo (para las horas de cada persona).
  const tramos = await prisma.tramoTrabajo.findMany({
    where: { inicio: { gte: desde, lt: hasta } },
    select: {
      inicio: true,
      fin: true,
      cortador: { select: { id: true, nombre: true, cargo: true } },
      subproceso: { select: { tipo: true, ordenTrabajoId: true } },
    },
  });

  const porPersona = new Map();
  for (const t of tramos) {
    const p = porPersona.get(t.cortador.id) ?? { ...t.cortador, tramos: [], porTipo: {}, ordenes: new Set(), dias: new Set() };
    p.tramos.push(t);
    (p.porTipo[t.subproceso.tipo] ??= []).push(t);
    p.ordenes.add(t.subproceso.ordenTrabajoId);
    p.dias.add(diaColombia(t.inicio));
    porPersona.set(t.cortador.id, p);
  }
  const cortadores = [...porPersona.values()]
    .map((p) => {
      const fila = { id: p.id, nombre: p.nombre, cargo: p.cargo, ordenes: p.ordenes.size, dias: p.dias.size };
      for (const tipo of SUBPROCESOS) fila[tipo] = horas(segundosPersona(p.porTipo[tipo] ?? [], ahora));
      fila.total = horas(segundosPersona(p.tramos, ahora));
      fila.promedioDia = fila.dias ? redondear(fila.total / fila.dias) : 0;
      return fila;
    })
    .sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre));

  // Órdenes con trabajo en el periodo: sus tiempos completos (todos sus tramos, no solo los del periodo).
  const ids = [...new Set(tramos.map((t) => t.subproceso.ordenTrabajoId))];
  const lista = ids.length
    ? await prisma.ordenTrabajo.findMany({
        where: { id: { in: ids } },
        orderBy: [{ op: 'asc' }, { referencia: 'asc' }],
        select: {
          id: true,
          op: true,
          referencia: true,
          estado: true,
          tallas: true,
          finalizadaEn: true,
          subprocesos: { select: { tipo: true, tramos: { select: { inicio: true, fin: true } } } },
          ordenCorte: { select: { colores: { select: { tallas: true } } } },
        },
      })
    : [];

  const ordenes = lista.map((o) => {
    const r = resumenTiempos(o.subprocesos, ahora);
    const { prendas, origen } = prendasDe(o);
    const personaPorTipo = Object.fromEntries(
      SUBPROCESOS.map((tipo) => [tipo, segundosPersona(o.subprocesos.find((s) => s.tipo === tipo)?.tramos ?? [], ahora)]),
    );
    const fila = {
      id: o.id,
      op: o.op,
      referencia: o.referencia,
      estado: ESTADOS_TRABAJO[o.estado] ?? o.estado,
      finalizada: o.estado === 'FINALIZADA',
      prendas,
      origenPrendas: origen,
      suma: horas(r.suma),
      horasPersona: horas(r.horasPersona),
      principioAFin: horas(r.principioAFin),
      minPrenda: prendas > 0 ? minutos(r.horasPersona / prendas) : null,
      _personaPorTipo: personaPorTipo,
      _segPersona: r.horasPersona,
    };
    for (const tipo of SUBPROCESOS) fila[tipo] = horas(r.porSubproceso[tipo]);
    return fila;
  });

  // Promedio por prenda: solo órdenes finalizadas que tengan prendas (las demás aún no están completas).
  const completas = ordenes.filter((o) => o.finalizada && o.prendas > 0);
  const prendasCompletas = completas.reduce((s, o) => s + o.prendas, 0);
  const promedio = {
    ordenes: completas.length,
    prendas: prendasCompletas,
    porTipo: Object.fromEntries(
      SUBPROCESOS.map((tipo) => [
        tipo,
        prendasCompletas ? minutos(completas.reduce((s, o) => s + o._personaPorTipo[tipo], 0) / prendasCompletas) : null,
      ]),
    ),
    total: prendasCompletas ? minutos(completas.reduce((s, o) => s + o._segPersona, 0) / prendasCompletas) : null,
  };

  const totales = {
    personas: cortadores.length,
    horas: redondear(cortadores.reduce((s, c) => s + c.total, 0)),
    ordenes: ordenes.length,
    finalizadas: ordenes.filter((o) => o.finalizada).length,
    prendas: ordenes.reduce((s, o) => s + o.prendas, 0),
  };
  return { periodo, cortadores, ordenes: ordenes.map(({ _personaPorTipo, _segPersona, ...o }) => o), promedio, totales };
}

// ---------- Descargas: Excel y PDF ----------

const NOMBRE_REPORTE = 'Reporte de tiempos de corte';
const HORAS = METROS; // dos decimales
const VACIO = 'No hubo tiempos registrados en este periodo.';

function partesTiempos({ periodo, cortadores, ordenes, promedio, totales }) {
  const datosTxt = `Periodo: ${periodo.titulo.charAt(0).toLowerCase()}${periodo.titulo.slice(1)}`;
  const notaTxt = [
    'Horas en decimal (1,50 = 1 h 30 min)',
    'Horas-persona = suma de lo que trabajó cada persona',
    `Generado el ${formatoFechaHora(new Date())}`,
  ].join('  ·  ');
  const colsTipo = SUBPROCESOS.map((tipo) => ({ clave: tipo, titulo: `${NOMBRE_SUBPROCESO[tipo]} (h)`, ancho: 9, formato: HORAS }));
  const sumaCol = (lista, clave) => redondear(lista.reduce((s, x) => s + (x[clave] ?? 0), 0));

  const filaPromedio = {
    concepto: `Minutos-persona por prenda (${promedio.ordenes} órdenes finalizadas, ${promedio.prendas} prendas)`,
    ...Object.fromEntries(SUBPROCESOS.map((t) => [t, promedio.porTipo[t] ?? ''])),
    total: promedio.total ?? '',
  };

  const partes = [
    {
      nombre: 'Por cortador',
      titulo: 'Horas por cortador',
      contenidoTxt: 'Hoja 1 de 3 · Horas trabajadas por cada persona en el periodo',
      columnas: [
        { clave: 'nombre', titulo: 'Persona', ancho: 22, valor: (f) => lineas(f.nombre, f.cargo) },
        ...colsTipo,
        { clave: 'total', titulo: 'Total (h)', ancho: 9, formato: HORAS },
        { clave: 'dias', titulo: 'Días trabajados', ancho: 8, formato: ENTERO },
        { clave: 'promedioDia', titulo: 'Promedio por día (h)', ancho: 9, formato: HORAS },
        { clave: 'ordenes', titulo: 'OP trabajadas', ancho: 8, formato: ENTERO },
      ],
      filas: cortadores,
      totales: { ...Object.fromEntries(SUBPROCESOS.map((t) => [t, sumaCol(cortadores, t)])), total: totales.horas },
    },
    {
      nombre: 'Por OP',
      titulo: 'Tiempos por OP',
      contenidoTxt: 'Hoja 2 de 3 · Órdenes de trabajo con tiempo en el periodo (con su tiempo completo)',
      columnas: [
        { clave: 'op', titulo: 'OP · referencia', ancho: 14, valor: (f) => lineas(`${f.op} · ${f.referencia}`, f.estado) },
        ...colsTipo,
        { clave: 'horasPersona', titulo: 'Horas-persona', ancho: 9, formato: HORAS },
        { clave: 'principioAFin', titulo: 'De principio a fin (h)', ancho: 9, formato: HORAS },
        { clave: 'prendas', titulo: 'Prendas', ancho: 8, valor: (f) => (f.prendas ? lineas(String(f.prendas), f.origenPrendas) : '') },
        { clave: 'minPrenda', titulo: 'Min-persona por prenda', ancho: 9, formato: HORAS },
      ],
      filas: ordenes,
      totales: {
        ...Object.fromEntries(SUBPROCESOS.map((t) => [t, sumaCol(ordenes, t)])),
        horasPersona: sumaCol(ordenes, 'horasPersona'),
        prendas: String(totales.prendas),
      },
    },
    {
      nombre: 'Promedio por prenda',
      titulo: 'Promedio por prenda',
      contenidoTxt: 'Hoja 3 de 3 · Minutos-persona que toma cada prenda, por subproceso',
      columnas: [
        { clave: 'concepto', titulo: 'Concepto', ancho: 30 },
        ...SUBPROCESOS.map((tipo) => ({ clave: tipo, titulo: `${NOMBRE_SUBPROCESO[tipo]} (min)`, ancho: 9, formato: HORAS })),
        { clave: 'total', titulo: 'Total (min)', ancho: 9, formato: HORAS },
      ],
      filas: promedio.ordenes ? [filaPromedio] : [],
      vacio: 'Ninguna orden con prendas se finalizó con tiempo en este periodo.',
    },
  ];
  return { asunto: `Tiempos de corte del ${periodo.desde} al ${periodo.hasta}`, datosTxt, notaTxt, partes };
}

/** Libro de Excel del reporte (Buffer): hojas 'Por cortador', 'Por OP' y 'Promedio por prenda'. */
export async function excelTiemposCorte(datos) {
  const { asunto, datosTxt, notaTxt, partes } = partesTiempos(datos);
  const { libro, logo } = await nuevoLibro(NOMBRE_REPORTE, asunto);
  for (const p of partes) agregarHoja(libro, { vacio: VACIO, ...p, logo, nombreReporte: NOMBRE_REPORTE, datosTxt, notaTxt });
  return bufferDeLibro(libro);
}

/** El mismo reporte en PDF (Buffer). */
export async function pdfTiemposCorte(datos) {
  const { asunto, datosTxt, notaTxt, partes } = partesTiempos(datos);
  const contenido = partes.flatMap((p, i) => [
    encabezadoPdf({ nombreReporte: NOMBRE_REPORTE, contenidoTxt: p.contenidoTxt.replace(/^Hoja/, 'Parte'), datosTxt, notaTxt, saltoAntes: i > 0 }),
    tablaPdf({ vacio: VACIO, ...p }),
  ]);
  return generarPdf({ nombreReporte: NOMBRE_REPORTE, asunto, contenido });
}

/** Nombre del archivo, ej. "reporte-tiempos-corte-2026-12-07-a-2026-12-13.xlsx" (o .pdf). */
export const nombreArchivo = (periodo, extension = 'xlsx') => `reporte-tiempos-corte-${periodo.desde}-a-${periodo.hasta}.${extension}`;
