// Reporte de tiempos de corte: junta los tiempos que la sala ya registra en las órdenes de trabajo
// (tramos de cada persona en Trazo, Extendido, Corte, Tiqueteo…) y los muestra de tres formas:
// - Por cortador: horas trabajadas en el periodo, por subproceso.
// - Por OP: cuánto tomó cada orden de trabajo y cuántos minutos-persona costó cada prenda.
// - Promedio por prenda: minutos-persona por prenda de cada subproceso (solo órdenes finalizadas).
// El periodo se escoge por la fecha (hora de Colombia) en que empezó cada tramo.
import { prisma } from '@/lib/prisma';
import { formatoFechaHora } from '@/lib/formato';
import { SUBPROCESOS, subprocesosDe, NOMBRE_SUBPROCESO, ESTADOS_TRABAJO, CIERRES_TRAMO, segundosPersona, resumenTiempos } from '@/lib/trabajo';
import { tallasDeHoja } from '@/lib/tallas';
import { redondear } from '@/lib/reglas';
import { lineas, paraArchivo, METROS, ENTERO, HORAS, MINUTOS } from './comun';
import { semanaDelAno } from './llegadas';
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
  if (orden.ordenCorte) {
    const { total } = tallasDeHoja(orden.tallas, orden.ordenCorte.colores);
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
          ordenCorte: { select: { colores: { select: { tela: true, tallas: true } } } },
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
      _lleva: subprocesosDe(o.subprocesos),
      _segPersona: r.horasPersona,
    };
    for (const tipo of SUBPROCESOS) fila[tipo] = horas(r.porSubproceso[tipo]);
    return fila;
  });

  // Promedio por prenda: solo órdenes finalizadas que tengan prendas (las demás aún no están completas).
  const completas = ordenes.filter((o) => o.finalizada && o.prendas > 0);
  const prendasCompletas = completas.reduce((s, o) => s + o.prendas, 0);
  // Corte cenefa se promedia solo con las órdenes que lo llevan.
  const promedioDe = (tipo) => {
    const suyas = completas.filter((o) => o._lleva.includes(tipo));
    const prendas = suyas.reduce((s, o) => s + o.prendas, 0);
    return prendas ? minutos(suyas.reduce((s, o) => s + o._personaPorTipo[tipo], 0) / prendas) : null;
  };
  const promedio = {
    ordenes: completas.length,
    prendas: prendasCompletas,
    porTipo: Object.fromEntries(SUBPROCESOS.map((tipo) => [tipo, promedioDe(tipo)])),
    total: prendasCompletas ? minutos(completas.reduce((s, o) => s + o._segPersona, 0) / prendasCompletas) : null,
  };

  const totales = {
    personas: cortadores.length,
    horas: redondear(cortadores.reduce((s, c) => s + c.total, 0)),
    ordenes: ordenes.length,
    finalizadas: ordenes.filter((o) => o.finalizada).length,
    prendas: ordenes.reduce((s, o) => s + o.prendas, 0),
  };
  // Columnas de los subprocesos: los de siempre, y Corte cenefa solo si alguna orden del periodo lo llevó.
  const tipos = subprocesosDe(lista.flatMap((o) => o.subprocesos));
  return { periodo, tipos, cortadores, ordenes: ordenes.map(({ _personaPorTipo, _lleva, _segPersona, ...o }) => o), promedio, totales };
}

// ---------- Descargas: Excel y PDF ----------

const NOMBRE_REPORTE = 'Reporte de tiempos de corte';
const VACIO = 'No hubo tiempos registrados en este periodo.';

function partesTiempos({ periodo, tipos, cortadores, ordenes, promedio, totales }) {
  const datosTxt = `Periodo: ${periodo.titulo.charAt(0).toLowerCase()}${periodo.titulo.slice(1)}`;
  const notaTxt = [
    'Horas-persona = suma de lo que trabajó cada persona',
    `Generado el ${formatoFechaHora(new Date())}`,
  ].join('  ·  ');
  const colsTipo = tipos.map((tipo) => ({ clave: tipo, titulo: `${NOMBRE_SUBPROCESO[tipo]}`, ancho: 9, formato: HORAS }));
  const sumaCol = (lista, clave) => redondear(lista.reduce((s, x) => s + (x[clave] ?? 0), 0));

  const filaPromedio = {
    concepto: `Minutos-persona por prenda (${promedio.ordenes} órdenes finalizadas, ${promedio.prendas} prendas)`,
    ...Object.fromEntries(tipos.map((t) => [t, promedio.porTipo[t] ?? ''])),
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
        { clave: 'total', titulo: 'Total', ancho: 9, formato: HORAS },
        { clave: 'dias', titulo: 'Días trabajados', ancho: 8, formato: ENTERO },
        { clave: 'promedioDia', titulo: 'Promedio por día', ancho: 9, formato: HORAS },
        { clave: 'ordenes', titulo: 'OP trabajadas', ancho: 8, formato: ENTERO },
      ],
      filas: cortadores,
      totales: { ...Object.fromEntries(tipos.map((t) => [t, sumaCol(cortadores, t)])), total: totales.horas },
    },
    {
      nombre: 'Por OP',
      titulo: 'Tiempos por OP',
      contenidoTxt: 'Hoja 2 de 3 · Órdenes de trabajo con tiempo en el periodo (con su tiempo completo)',
      columnas: [
        { clave: 'op', titulo: 'OP · referencia', ancho: 14, valor: (f) => lineas(`${f.op} · ${f.referencia}`, f.estado) },
        ...colsTipo,
        { clave: 'horasPersona', titulo: 'Horas-persona', ancho: 9, formato: HORAS },
        { clave: 'principioAFin', titulo: 'De principio a fin', ancho: 9, formato: HORAS },
        { clave: 'prendas', titulo: 'Prendas', ancho: 8, valor: (f) => (f.prendas ? lineas(String(f.prendas), f.origenPrendas) : '') },
        { clave: 'minPrenda', titulo: 'Min-persona por prenda', ancho: 9, formato: MINUTOS },
      ],
      filas: ordenes,
      totales: {
        ...Object.fromEntries(tipos.map((t) => [t, sumaCol(ordenes, t)])),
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
        ...tipos.map((tipo) => ({ clave: tipo, titulo: NOMBRE_SUBPROCESO[tipo], ancho: 9, formato: MINUTOS })),
        { clave: 'total', titulo: 'Total', ancho: 9, formato: MINUTOS },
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

// ---------- Tiempos de una persona ----------

const DIAS_SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const horaColombia = new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', hour: 'numeric', minute: '2-digit', hour12: true });
/** Hora en Colombia, ej. "7:05 a. m.". */
export const horaCorta = (fecha) => (fecha ? horaColombia.format(new Date(fecha)) : '');
const lunesDeDia = (texto) => {
  const f = new Date(`${texto}T00:00:00.000Z`);
  return new Date(f.getTime() - ((f.getUTCDay() + 6) % 7) * 86400000).toISOString().slice(0, 10);
};
const domingoDe = (lunes) => new Date(new Date(`${lunes}T00:00:00.000Z`).getTime() + 6 * 86400000).toISOString().slice(0, 10);
const diaCorto = (texto) => texto.split('-').reverse().slice(0, 2).join('/');

/** Agrupa tramos por una clave y suma horas por subproceso. */
function agrupar(tramos, clave, extra, ahora) {
  const grupos = new Map();
  for (const t of tramos) {
    const k = clave(t);
    const g = grupos.get(k) ?? { clave: k, tramos: [], ordenes: new Set(), dias: new Set() };
    g.tramos.push(t);
    g.ordenes.add(t.ordenId);
    g.dias.add(t.dia);
    grupos.set(k, g);
  }
  return [...grupos.values()]
    .sort((a, b) => (a.clave < b.clave ? -1 : a.clave > b.clave ? 1 : 0))
    .map((g) => {
      const fila = { clave: g.clave, ordenes: g.ordenes.size, dias: g.dias.size, ...extra(g) };
      for (const tipo of SUBPROCESOS) fila[tipo] = horas(segundosPersona(g.tramos.filter((t) => t.tipo === tipo), ahora));
      fila.total = horas(segundosPersona(g.tramos, ahora));
      return fila;
    });
}

/**
 * Tiempos de una persona en el periodo: { cortador, periodo, semanas, dias, ordenes, registros, total }
 * - semanas: una fila por semana (de lunes a domingo)
 * - dias: una fila por día trabajado, con la hora en que empezó y terminó
 * - ordenes: una fila por OP en la que trabajó
 * - registros: cada tramo (empezó, paró, OP, subproceso, duración y por qué paró)
 */
export async function reportePersona(cortadorId, periodo, { op = '' } = {}, ahora = Date.now()) {
  const cortador = await prisma.cortador.findUnique({ where: { id: cortadorId }, select: { id: true, nombre: true, cargo: true, documento: true } });
  if (!cortador) return null;
  const desde = inicioDia(periodo.desde);
  const hasta = new Date(inicioDia(periodo.hasta).getTime() + 24 * 3600 * 1000);
  // Con OP se busca en todas las fechas (por número de OP o referencia); sin OP, en el periodo.
  const buscaOp = String(op ?? '').trim();
  const lista = await prisma.tramoTrabajo.findMany({
    where: buscaOp
      ? {
          cortadorId,
          subproceso: { orden: { OR: [{ op: { contains: buscaOp, mode: 'insensitive' } }, { referencia: { contains: buscaOp, mode: 'insensitive' } }] } },
        }
      : { cortadorId, inicio: { gte: desde, lt: hasta } },
    orderBy: { inicio: 'asc' },
    select: {
      inicio: true,
      fin: true,
      cierre: true,
      subproceso: { select: { tipo: true, orden: { select: { id: true, op: true, referencia: true } } } },
    },
  });
  const tramos = lista.map((t) => ({
    inicio: t.inicio,
    fin: t.fin,
    cierre: t.cierre,
    tipo: t.subproceso.tipo,
    ordenId: t.subproceso.orden.id,
    op: t.subproceso.orden.op,
    referencia: t.subproceso.orden.referencia,
    dia: diaColombia(t.inicio),
  }));

  const semanas = agrupar(tramos, (t) => lunesDeDia(t.dia), (g) => ({
    semana: semanaDelAno(g.clave),
    titulo: `Semana ${semanaDelAno(g.clave)}`,
    rango: `${diaCorto(g.clave)} al ${diaCorto(domingoDe(g.clave))}`,
  }), ahora);
  for (const s of semanas) s.promedioDia = s.dias ? redondear(s.total / s.dias) : 0;

  const dias = agrupar(tramos, (t) => t.dia, (g) => {
    const fines = g.tramos.map((t) => (t.fin ? new Date(t.fin).getTime() : null));
    return {
      titulo: `${DIAS_SEMANA[new Date(`${g.clave}T00:00:00.000Z`).getUTCDay()]} ${diaCorto(g.clave)}`,
      fecha: g.clave,
      entrada: horaCorta(g.tramos[0].inicio),
      salida: fines.some((f) => f === null) ? 'Trabajando' : horaCorta(Math.max(...fines)),
    };
  }, ahora);

  const ordenes = agrupar(tramos, (t) => `${t.op}·${t.referencia}·${t.ordenId}`, (g) => ({
    id: g.tramos[0].ordenId,
    titulo: `${g.tramos[0].op} · ${g.tramos[0].referencia}`,
    primerDia: diaCorto(g.tramos[0].dia),
    ultimoDia: diaCorto(g.tramos[g.tramos.length - 1].dia),
    empezo: `${diaCorto(g.tramos[0].dia)} ${horaCorta(g.tramos[0].inicio)}`,
    termino: g.tramos.some((t) => !t.fin)
      ? 'Trabajando'
      : (() => {
          const ultimo = Math.max(...g.tramos.map((t) => new Date(t.fin).getTime()));
          return `${diaCorto(diaColombia(ultimo))} ${horaCorta(ultimo)}`;
        })(),
  }), ahora);

  const registros = tramos.map((t) => ({
    fecha: t.dia,
    dia: `${DIAS_SEMANA[new Date(`${t.dia}T00:00:00.000Z`).getUTCDay()]} ${diaCorto(t.dia)}`,
    empezo: horaCorta(t.inicio),
    paro: t.fin ? horaCorta(t.fin) : 'Trabajando',
    ordenId: t.ordenId,
    op: `${t.op} · ${t.referencia}`,
    subproceso: NOMBRE_SUBPROCESO[t.tipo] ?? t.tipo,
    horas: horas(segundosPersona([t], ahora)),
    cierre: t.fin ? CIERRES_TRAMO[t.cierre] ?? '' : 'Sigue corriendo',
  }));

  const total = {
    ...Object.fromEntries(SUBPROCESOS.map((tipo) => [tipo, horas(segundosPersona(tramos.filter((t) => t.tipo === tipo), ahora))])),
    total: horas(segundosPersona(tramos, ahora)),
    dias: new Set(tramos.map((t) => t.dia)).size,
    ordenes: new Set(tramos.map((t) => t.ordenId)).size,
  };
  total.promedioDia = total.dias ? redondear(total.total / total.dias) : 0;
  return { cortador, periodo, tipos: subprocesosDe(tramos), op: buscaOp, semanas, dias, ordenes, registros, total };
}

/** OP en las que ha trabajado una persona (para sugerirlas en el buscador), las más recientes primero. */
export async function opsDePersona(cortadorId) {
  const filas = await prisma.ordenTrabajo.findMany({
    where: { subprocesos: { some: { tramos: { some: { cortadorId } } } } },
    orderBy: { id: 'desc' },
    take: 300,
    select: { op: true, referencia: true },
  });
  return filas;
}

function partesPersona({ cortador, periodo, tipos, op, semanas, dias, ordenes, registros, total }) {
  const datosTxt = op
    ? `Persona: ${cortador.nombre} (${cortador.cargo}) · OP buscada: ${op} (todas las fechas)`
    : `Persona: ${cortador.nombre} (${cortador.cargo}) · Periodo: ${periodo.titulo.charAt(0).toLowerCase()}${periodo.titulo.slice(1)}`;
  const notaTxt = [`Generado el ${formatoFechaHora(new Date())}`].join('  ·  ');
  const colsTipo = tipos.map((tipo) => ({ clave: tipo, titulo: `${NOMBRE_SUBPROCESO[tipo]}`, ancho: 8, formato: HORAS }));
  const totalTipos = { ...Object.fromEntries(tipos.map((t) => [t, total[t]])), total: total.total };
  const partes = [
    {
      nombre: 'Por semana',
      titulo: 'Por semana',
      contenidoTxt: 'Hoja 1 de 4 · Horas por semana (de lunes a domingo)',
      columnas: [
        { clave: 'titulo', titulo: 'Semana', ancho: 16, valor: (f) => lineas(f.titulo, f.rango) },
        ...colsTipo,
        { clave: 'total', titulo: 'Total', ancho: 8, formato: HORAS },
        { clave: 'dias', titulo: 'Días', ancho: 6, formato: ENTERO },
        { clave: 'promedioDia', titulo: 'Promedio por día', ancho: 9, formato: HORAS },
        { clave: 'ordenes', titulo: 'OP', ancho: 6, formato: ENTERO },
      ],
      filas: semanas,
      totales: { ...totalTipos, dias: total.dias, promedioDia: total.promedioDia, ordenes: total.ordenes },
    },
    {
      nombre: 'Por día',
      titulo: 'Por día',
      contenidoTxt: 'Hoja 2 de 4 · Horas por día, con la hora en que empezó y terminó',
      columnas: [
        { clave: 'titulo', titulo: 'Día', ancho: 14 },
        { clave: 'entrada', titulo: 'Empezó', ancho: 10 },
        { clave: 'salida', titulo: 'Terminó', ancho: 10 },
        ...colsTipo,
        { clave: 'total', titulo: 'Total', ancho: 8, formato: HORAS },
        { clave: 'ordenes', titulo: 'OP', ancho: 6, formato: ENTERO },
      ],
      filas: dias,
      totales: totalTipos,
    },
    {
      nombre: 'Por OP',
      titulo: 'Por OP',
      contenidoTxt: 'Hoja 3 de 4 · Horas en cada OP (solo lo de esta persona)',
      columnas: [
        { clave: 'titulo', titulo: 'OP · referencia', ancho: 14 },
        { clave: 'empezo', titulo: 'Empezó', ancho: 11 },
        { clave: 'termino', titulo: 'Terminó', ancho: 11 },
        ...colsTipo,
        { clave: 'total', titulo: 'Total', ancho: 8, formato: HORAS },
        { clave: 'dias', titulo: 'Días', ancho: 6, formato: ENTERO },
      ],
      filas: ordenes,
      totales: totalTipos,
    },
    {
      nombre: 'Registros',
      titulo: 'Registros',
      contenidoTxt: 'Hoja 4 de 4 · Cada vez que empezó y paró',
      columnas: [
        { clave: 'dia', titulo: 'Día', ancho: 13 },
        { clave: 'empezo', titulo: 'Empezó', ancho: 10 },
        { clave: 'paro', titulo: 'Paró', ancho: 10 },
        { clave: 'op', titulo: 'OP · referencia', ancho: 14 },
        { clave: 'subproceso', titulo: 'Subproceso', ancho: 10 },
        { clave: 'horas', titulo: 'Horas', ancho: 7, formato: HORAS },
        { clave: 'cierre', titulo: 'Por qué paró', ancho: 18 },
      ],
      filas: registros,
      totales: { horas: total.total },
    },
  ];
  return { asunto: `Tiempos de ${cortador.nombre} del ${periodo.desde} al ${periodo.hasta}`, datosTxt, notaTxt, partes };
}

const VACIO_PERSONA = 'Esta persona no tiene tiempos registrados en este periodo.';
const NOMBRE_PERSONA = 'Tiempos de corte por persona';

export async function excelPersona(datos) {
  const { asunto, datosTxt, notaTxt, partes } = partesPersona(datos);
  const { libro, logo } = await nuevoLibro(NOMBRE_PERSONA, asunto);
  for (const p of partes) agregarHoja(libro, { ...p, logo, nombreReporte: NOMBRE_PERSONA, datosTxt, notaTxt, vacio: VACIO_PERSONA });
  return bufferDeLibro(libro);
}

export async function pdfPersona(datos) {
  const { asunto, datosTxt, notaTxt, partes } = partesPersona(datos);
  const contenido = partes.flatMap((p, i) => [
    encabezadoPdf({ nombreReporte: NOMBRE_PERSONA, contenidoTxt: p.contenidoTxt.replace(/^Hoja/, 'Parte'), datosTxt, notaTxt, saltoAntes: i > 0 }),
    tablaPdf({ ...p, vacio: VACIO_PERSONA }),
  ]);
  return generarPdf({ nombreReporte: NOMBRE_PERSONA, asunto, contenido });
}

/** Nombre del archivo, ej. "tiempos-ana-ruiz-2026-12-07-a-2026-12-13.xlsx". */
export const nombreArchivoPersona = (cortador, periodo, extension = 'xlsx', op = '') =>
  `tiempos-${paraArchivo(cortador.nombre).toLowerCase()}-${op ? `op-${paraArchivo(op)}` : `${periodo.desde}-a-${periodo.hasta}`}.${extension}`;
