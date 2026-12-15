// Reportes de cortes: todo lo que pasa en la sala de corte en un periodo, para sacar costos.
// Junta los tiempos de cada persona (tramos de Trazo, Extendido, Corte y Tiqueteo), los trazos reales
// de cada hoja de corte (los que se escriben al final, en el formato), las prendas, los metros de tela
// usados y los rollos que se usaron fuera de la orden con autorización del administrador.
//
// Filtros: fechas, subproceso, trabajador, OP/referencia y estado de la orden. Agrupado por día,
// semana o mes.
// - Las horas cuentan por la fecha (hora de Colombia) en que empezó cada tramo.
// - Los trazos cuentan en la fecha en que terminó el Trazo de la orden (con la cantidad de trazos de
//   su hoja de corte). Si se filtra un trabajador, solo cuentan los trazos de las órdenes en cuyo Trazo
//   trabajó esa persona.
import { prisma } from '@/lib/prisma';
import { fechaHoy, formatoFechaHora, idRollo, idRolloSinOc } from '@/lib/formato';
import { SUBPROCESOS, NOMBRE_SUBPROCESO, ESTADOS_TRABAJO, segundosPersona, segundosUnion, resumenTiempos } from '@/lib/trabajo';
import { totalesPorTalla } from '@/lib/corte';
import { redondear } from '@/lib/reglas';
import { lineas, METROS, ENTERO } from './comun';
import { semanaDelAno, leerPeriodo } from './llegadas';
import { nuevoLibro, agregarHoja, bufferDeLibro } from './excel';
import { encabezadoPdf, tablaPdf, generarPdf } from './pdf';

const OFFSET_COLOMBIA = '-05:00';
const inicioDia = (texto) => new Date(`${texto}T00:00:00.000${OFFSET_COLOMBIA}`);
const diaColombia = (fecha) => new Date(new Date(fecha).getTime() - 5 * 3600 * 1000).toISOString().slice(0, 10);
const horas = (segundos) => redondear((segundos || 0) / 3600);
const minutos = (segundos) => redondear((segundos || 0) / 60);
const num = (v) => (v === null || v === undefined ? null : Number(v));

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const lunesDe = (texto) => {
  const f = new Date(`${texto}T00:00:00.000Z`);
  return new Date(f.getTime() - ((f.getUTCDay() + 6) % 7) * 86400000).toISOString().slice(0, 10);
};
const sumarDias = (texto, n) => new Date(new Date(`${texto}T00:00:00.000Z`).getTime() + n * 86400000).toISOString().slice(0, 10);
const corto = (texto) => texto.split('-').reverse().slice(0, 2).join('/');

export const AGRUPAR = { dia: 'Día', semana: 'Semana', mes: 'Mes' };

/** Clave y nombre del grupo (día, semana o mes) de un día "AAAA-MM-DD". */
function grupoDe(dia, agrupar) {
  if (agrupar === 'mes') {
    const [a, m] = dia.split('-').map(Number);
    return { clave: dia.slice(0, 7), nombre: `${MESES[m - 1][0].toUpperCase()}${MESES[m - 1].slice(1)} ${a}` };
  }
  if (agrupar === 'semana') {
    const lunes = lunesDe(dia);
    return { clave: lunes, nombre: `Semana ${semanaDelAno(lunes)} (${corto(lunes)} al ${corto(sumarDias(lunes, 6))})` };
  }
  return { clave: dia, nombre: `${DIAS[new Date(`${dia}T00:00:00.000Z`).getUTCDay()]} ${corto(dia)}/${dia.slice(0, 4)}` };
}

/** Atajos de fechas: hoy, esta semana, la pasada, este mes, el pasado y este año. */
export function atajosCortes() {
  const hoy = fechaHoy();
  const lunes = lunesDe(hoy);
  const mes = hoy.slice(0, 7);
  const [a, m] = mes.split('-').map(Number);
  const ultimo = (aa, mm) => new Date(Date.UTC(aa, mm, 0)).toISOString().slice(0, 10);
  const mesPasado = m === 1 ? [a - 1, 12] : [a, m - 1];
  return [
    { texto: 'Hoy', desde: hoy, hasta: hoy, agrupar: 'dia' },
    { texto: 'Esta semana', desde: lunes, hasta: sumarDias(lunes, 6), agrupar: 'dia' },
    { texto: 'Semana pasada', desde: sumarDias(lunes, -7), hasta: sumarDias(lunes, -1), agrupar: 'dia' },
    { texto: 'Este mes', desde: `${mes}-01`, hasta: ultimo(a, m), agrupar: 'semana' },
    { texto: 'Mes pasado', desde: `${mesPasado[0]}-${String(mesPasado[1]).padStart(2, '0')}-01`, hasta: ultimo(...mesPasado), agrupar: 'semana' },
    { texto: 'Este año', desde: `${a}-01-01`, hasta: `${a}-12-31`, agrupar: 'mes' },
  ];
}

/** Filtros de la página o de la descarga (searchParams). */
export function leerFiltros(sp = {}) {
  const texto = (v) => (typeof v === 'string' ? v.trim() : '');
  const periodo = leerPeriodo(sp);
  const agrupar = AGRUPAR[texto(sp.agrupar)] ? texto(sp.agrupar) : periodo.tipo === 'mes' ? 'semana' : 'dia';
  const subproceso = SUBPROCESOS.includes(texto(sp.subproceso)) ? texto(sp.subproceso) : '';
  const cortadorId = /^\d{1,9}$/.test(texto(sp.cortador)) ? Number(texto(sp.cortador)) : null;
  const buscar = texto(sp.buscar).slice(0, 60);
  const estado = ['EN_PROCESO', 'FINALIZADA'].includes(texto(sp.estado)) ? texto(sp.estado) : '';
  return { periodo, agrupar, subproceso, cortadorId, buscar, estado };
}

/** Los filtros como texto de URL (para enlaces y descargas). */
export function consultaFiltros(f, cambios = {}) {
  const x = { desde: f.periodo.desde, hasta: f.periodo.hasta, agrupar: f.agrupar, subproceso: f.subproceso, cortador: f.cortadorId ?? '', buscar: f.buscar, estado: f.estado, ...cambios };
  return new URLSearchParams(Object.entries(x).filter(([, v]) => v !== '' && v !== null && v !== undefined).map(([k, v]) => [k, String(v)])).toString();
}

/** Filtro de la orden de trabajo (OP/referencia y estado). Las anuladas no salen. */
function dondeOrden({ buscar, estado }) {
  const y = [{ estado: estado || { not: 'ANULADA' } }];
  if (buscar) {
    y.push({
      OR: [
        { op: { contains: buscar, mode: 'insensitive' } },
        { referencia: { contains: buscar, mode: 'insensitive' } },
        { descripcion: { contains: buscar, mode: 'insensitive' } },
      ],
    });
  }
  return { AND: y };
}

/** Prendas de una orden: las cortadas en su hoja de corte; si no tiene hoja, las de la ficha. */
function prendasDe(orden) {
  if (orden.ordenCorte?.colores?.length) {
    const total = totalesPorTalla(orden.ordenCorte.colores).total;
    if (total > 0) return { prendas: total, origen: 'Cortadas' };
  }
  const deFicha = (Array.isArray(orden.tallas) ? orden.tallas : []).reduce((s, t) => s + (Number(t?.unidades) || 0), 0);
  return deFicha > 0 ? { prendas: deFicha, origen: 'Según ficha' } : { prendas: 0, origen: '' };
}

/** Trazos reales de la hoja de corte (los que tienen largo) y sus metros. */
function trazosDe(hoja) {
  const lista = (hoja?.trazos ?? []).filter((t) => num(t.largo) > 0);
  return { trazos: lista.length, metrosTrazo: redondear(lista.reduce((s, t) => s + num(t.largo), 0)) };
}

const codigoSalida = (s) => (s.recepcionRolloId ? idRollo(s.recepcionRolloId) : idRolloSinOc(s.rolloSinOcId));
const telaSalida = (s) => {
  const t = s.recepcionRollo?.detalle?.ordenDetalle?.tela ?? s.rolloSinOc?.tela;
  return t ? `${t.referencia}${t.color ? ` · ${t.color}` : ''}` : '';
};

/**
 * Datos del reporte:
 * { filtros, cortadoresLista, totales, grupos, subprocesos, trabajadores, ordenes, personasOrden, autorizaciones }
 */
export async function reporteCortes(filtros, ahora = Date.now()) {
  const { periodo, agrupar, subproceso, cortadorId } = filtros;
  const desde = inicioDia(periodo.desde);
  const hasta = new Date(inicioDia(periodo.hasta).getTime() + 24 * 3600 * 1000);
  const ordenDonde = dondeOrden(filtros);

  const [tramos, trazosTerminados, cortadoresLista] = await Promise.all([
    // Tramos de tiempo que empezaron en el periodo, con los filtros.
    prisma.tramoTrabajo.findMany({
      where: {
        inicio: { gte: desde, lt: hasta },
        ...(cortadorId ? { cortadorId } : {}),
        subproceso: { ...(subproceso ? { tipo: subproceso } : {}), orden: ordenDonde },
      },
      select: {
        inicio: true,
        fin: true,
        cortador: { select: { id: true, nombre: true, cargo: true } },
        subproceso: { select: { tipo: true, ordenTrabajoId: true } },
      },
    }),
    // Trazos que terminaron en el periodo (de ahí salen los trazos por día, semana o mes).
    prisma.subprocesoOrden.findMany({
      where: {
        tipo: 'TRAZO',
        terminadoEn: { gte: desde, lt: hasta },
        orden: ordenDonde,
        ...(cortadorId ? { tramos: { some: { cortadorId } } } : {}),
      },
      select: { terminadoEn: true, ordenTrabajoId: true, tramos: { select: { cortadorId: true } } },
    }),
    prisma.cortador.findMany({ orderBy: [{ activo: 'desc' }, { nombre: 'asc' }], select: { id: true, nombre: true, cargo: true, activo: true } }),
  ]);

  // Órdenes que aparecen en el reporte: las que tuvieron tiempo o terminaron su Trazo en el periodo.
  const ids = [...new Set([...tramos.map((t) => t.subproceso.ordenTrabajoId), ...trazosTerminados.map((s) => s.ordenTrabajoId)])];
  const lista = ids.length
    ? await prisma.ordenTrabajo.findMany({
        where: { id: { in: ids } },
        orderBy: [{ op: 'asc' }, { referencia: 'asc' }],
        select: {
          id: true,
          op: true,
          referencia: true,
          descripcion: true,
          estado: true,
          tallas: true,
          finalizadaEn: true,
          subprocesos: {
            select: {
              tipo: true,
              terminadoEn: true,
              tramos: { select: { inicio: true, fin: true, cortador: { select: { id: true, nombre: true, cargo: true } } } },
            },
          },
          ordenCorte: { select: { trazos: { select: { largo: true } }, colores: { select: { tallas: true } } } },
          salidasRollo: {
            orderBy: { id: 'asc' },
            select: {
              recepcionRolloId: true,
              rolloSinOcId: true,
              metrosUsados: true,
              sacadoEn: true,
              cerradoEn: true,
              fueraDeOrden: true,
              autorizaNombre: true,
              autorizaCedula: true,
              autorizaMotivo: true,
              recepcionRollo: { select: { detalle: { select: { ordenDetalle: { select: { tela: { select: { referencia: true, color: true } } } } } } } },
              rolloSinOc: { select: { tela: { select: { referencia: true, color: true } } } },
            },
          },
        },
      })
    : [];
  const porId = new Map(lista.map((o) => [o.id, o]));

  // ---- Por OP: tiempo completo de cada orden, personas, trazos, prendas y tela usada ----
  const ordenes = lista.map((o) => {
    const r = resumenTiempos(o.subprocesos, ahora);
    const { prendas, origen } = prendasDe(o);
    const { trazos, metrosTrazo } = trazosDe(o.ordenCorte);
    const personas = new Set(o.subprocesos.flatMap((s) => s.tramos.map((t) => t.cortador.id)));
    const fila = {
      id: o.id,
      op: o.op,
      referencia: o.referencia,
      estado: ESTADOS_TRABAJO[o.estado] ?? o.estado,
      finalizada: o.estado === 'FINALIZADA',
      horasPersona: horas(r.horasPersona),
      suma: horas(r.suma),
      principioAFin: horas(r.principioAFin),
      personas: personas.size,
      trazos,
      metrosTrazo,
      tieneHoja: Boolean(o.ordenCorte),
      prendas,
      origenPrendas: origen,
      minPrenda: prendas > 0 ? minutos(r.horasPersona / prendas) : null,
      rollos: o.salidasRollo.length,
      metrosUsados: redondear(o.salidasRollo.reduce((s, x) => s + (num(x.metrosUsados) ?? 0), 0)),
      fueraDeOrden: o.salidasRollo.filter((x) => x.fueraDeOrden).length,
    };
    for (const tipo of SUBPROCESOS) {
      const sub = o.subprocesos.find((s) => s.tipo === tipo);
      fila[tipo] = horas(r.porSubproceso[tipo]);
      fila[`p_${tipo}`] = new Set((sub?.tramos ?? []).map((t) => t.cortador.id)).size;
    }
    return fila;
  });

  // Personas de cada subproceso de cada OP (cuántos y quiénes hicieron cada función, y cuánto).
  const personasOrden = lista.flatMap((o) =>
    SUBPROCESOS.flatMap((tipo) => {
      const sub = o.subprocesos.find((s) => s.tipo === tipo);
      const porPersona = new Map();
      for (const t of sub?.tramos ?? []) {
        const p = porPersona.get(t.cortador.id) ?? { ...t.cortador, tramos: [] };
        p.tramos.push(t);
        porPersona.set(t.cortador.id, p);
      }
      return [...porPersona.values()]
        .map((p) => ({ op: o.op, referencia: o.referencia, ordenId: o.id, tipo, subproceso: NOMBRE_SUBPROCESO[tipo], nombre: p.nombre, cargo: p.cargo, horas: horas(segundosPersona(p.tramos, ahora)) }))
        .sort((a, b) => b.horas - a.horas);
    }),
  );

  // Trazos que cuentan en el periodo: los de las órdenes cuyo Trazo terminó en el periodo.
  const trazosPeriodo = trazosTerminados
    .map((s) => ({ ...s, dia: diaColombia(s.terminadoEn), orden: porId.get(s.ordenTrabajoId) }))
    .filter((s) => s.orden)
    .map((s) => ({ ...s, ...trazosDe(s.orden.ordenCorte), personas: new Set(s.tramos.map((t) => t.cortadorId)) }));

  // ---- Por día, semana o mes ----
  const grupos = new Map();
  const grupo = (dia) => {
    const g = grupoDe(dia, agrupar);
    if (!grupos.has(g.clave)) grupos.set(g.clave, { ...g, tramos: [], ordenes: new Set(), personas: new Set(), trazos: 0, metrosTrazo: 0, ordenesTrazo: 0 });
    return grupos.get(g.clave);
  };
  for (const t of tramos) {
    const g = grupo(diaColombia(t.inicio));
    g.tramos.push(t);
    g.ordenes.add(t.subproceso.ordenTrabajoId);
    g.personas.add(t.cortador.id);
  }
  for (const s of trazosPeriodo) {
    const g = grupo(s.dia);
    g.trazos += s.trazos;
    g.metrosTrazo = redondear(g.metrosTrazo + s.metrosTrazo);
    g.ordenesTrazo += 1;
  }
  const filasGrupos = [...grupos.values()]
    .sort((a, b) => (a.clave < b.clave ? -1 : 1))
    .map((g) => {
      const fila = { clave: g.clave, nombre: g.nombre, ordenes: g.ordenes.size, personas: g.personas.size, trazos: g.trazos, metrosTrazo: g.metrosTrazo, ordenesTrazo: g.ordenesTrazo };
      for (const tipo of SUBPROCESOS) fila[tipo] = horas(segundosPersona(g.tramos.filter((t) => t.subproceso.tipo === tipo), ahora));
      fila.total = horas(segundosPersona(g.tramos, ahora));
      return fila;
    });

  // ---- Por subproceso ----
  const filasSub = SUBPROCESOS.filter((tipo) => !subproceso || tipo === subproceso).map((tipo) => {
    const suyos = tramos.filter((t) => t.subproceso.tipo === tipo);
    const porOrden = new Map();
    for (const t of suyos) (porOrden.get(t.subproceso.ordenTrabajoId) ?? porOrden.set(t.subproceso.ordenTrabajoId, []).get(t.subproceso.ordenTrabajoId)).push(t);
    const nombres = new Map(suyos.map((t) => [t.cortador.id, t.cortador.nombre]));
    const real = [...porOrden.values()].reduce((s, l) => s + segundosUnion(l, ahora), 0);
    const persona = segundosPersona(suyos, ahora);
    // Minutos-persona por prenda: con las órdenes finalizadas que tienen prendas.
    const completas = [...porOrden.keys()].map((id) => ordenes.find((o) => o.id === id)).filter((o) => o?.finalizada && o.prendas > 0);
    const prendas = completas.reduce((s, o) => s + o.prendas, 0);
    const segCompletas = completas.reduce((s, o) => s + segundosPersona(porOrden.get(o.id), ahora), 0);
    const terminados = tipo === 'TRAZO' ? trazosPeriodo.length : null;
    return {
      tipo,
      nombre: NOMBRE_SUBPROCESO[tipo],
      ordenes: porOrden.size,
      personas: nombres.size,
      quienes: [...nombres.values()].sort((a, b) => a.localeCompare(b)).join(', '),
      horasPersona: horas(persona),
      horasReales: horas(real),
      promedioOrden: porOrden.size ? horas(real / porOrden.size) : 0,
      minPrenda: prendas ? minutos(segCompletas / prendas) : null,
      trazos: tipo === 'TRAZO' ? trazosPeriodo.reduce((s, x) => s + x.trazos, 0) : null,
      terminados,
    };
  });

  // ---- Por trabajador ----
  const porPersona = new Map();
  for (const t of tramos) {
    const p = porPersona.get(t.cortador.id) ?? { ...t.cortador, tramos: [], ordenes: new Set(), dias: new Set() };
    p.tramos.push(t);
    p.ordenes.add(t.subproceso.ordenTrabajoId);
    p.dias.add(diaColombia(t.inicio));
    porPersona.set(t.cortador.id, p);
  }
  const trabajadores = [...porPersona.values()]
    .map((p) => {
      const fila = { id: p.id, nombre: p.nombre, cargo: p.cargo, ordenes: p.ordenes.size, dias: p.dias.size };
      for (const tipo of SUBPROCESOS) fila[tipo] = horas(segundosPersona(p.tramos.filter((t) => t.subproceso.tipo === tipo), ahora));
      fila.total = horas(segundosPersona(p.tramos, ahora));
      fila.promedioDia = fila.dias ? redondear(fila.total / fila.dias) : 0;
      fila.trazos = trazosPeriodo.filter((s) => s.personas.has(p.id)).reduce((s, x) => s + x.trazos, 0);
      return fila;
    })
    .sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre));

  // ---- Rollos usados fuera de la orden (con autorización) ----
  const autorizaciones = lista.flatMap((o) =>
    o.salidasRollo
      .filter((s) => s.fueraDeOrden)
      .map((s) => ({
        op: o.op,
        referencia: o.referencia,
        ordenId: o.id,
        rollo: codigoSalida(s),
        tela: telaSalida(s),
        nombre: s.autorizaNombre ?? '',
        cedula: s.autorizaCedula ?? '',
        motivo: s.autorizaMotivo ?? '',
        fecha: s.sacadoEn.toISOString(),
        metrosUsados: num(s.metrosUsados),
      })),
  );

  const totales = {
    horasPersona: horas(segundosPersona(tramos, ahora)),
    personas: porPersona.size,
    ordenes: new Set(tramos.map((t) => t.subproceso.ordenTrabajoId)).size,
    finalizadas: ordenes.filter((o) => o.finalizada).length,
    trazos: trazosPeriodo.reduce((s, x) => s + x.trazos, 0),
    metrosTrazo: redondear(trazosPeriodo.reduce((s, x) => s + x.metrosTrazo, 0)),
    prendas: ordenes.filter((o) => o.finalizada).reduce((s, o) => s + o.prendas, 0),
    metrosUsados: redondear(ordenes.reduce((s, o) => s + o.metrosUsados, 0)),
    fueraDeOrden: autorizaciones.length,
  };

  return { filtros, cortadoresLista, totales, grupos: filasGrupos, subprocesos: filasSub, trabajadores, ordenes, personasOrden, autorizaciones };
}

// ---------- Descargas: Excel y PDF ----------

const NOMBRE_REPORTE = 'Reporte de cortes';
const HORAS = METROS; // dos decimales
const VACIO = 'No hubo trabajo registrado con estos filtros.';

/** Texto de los filtros para el encabezado de las descargas. */
function textoFiltros(datos) {
  const f = datos.filtros;
  const p = f.periodo.titulo;
  const partes = [`Periodo: ${p.charAt(0).toLowerCase()}${p.slice(1)}`, `por ${AGRUPAR[f.agrupar].toLowerCase()}`];
  if (f.subproceso) partes.push(`subproceso: ${NOMBRE_SUBPROCESO[f.subproceso]}`);
  if (f.cortadorId) partes.push(`trabajador: ${datos.cortadoresLista.find((c) => c.id === f.cortadorId)?.nombre ?? f.cortadorId}`);
  if (f.buscar) partes.push(`OP/referencia: ${f.buscar}`);
  if (f.estado) partes.push(`estado: ${ESTADOS_TRABAJO[f.estado]}`);
  return partes.join(' · ');
}

function partesCortes(datos) {
  const { totales } = datos;
  const datosTxt = textoFiltros(datos);
  const notaTxt = [
    'Horas en decimal (1,50 = 1 h 30 min)',
    'Horas-persona = suma de lo que trabajó cada persona',
    'Trazos = los de la hoja de corte',
    `Generado el ${formatoFechaHora(new Date())}`,
  ].join('  ·  ');
  const colsTipo = SUBPROCESOS.map((tipo) => ({ clave: tipo, titulo: `${NOMBRE_SUBPROCESO[tipo]} (h)`, ancho: 9, formato: HORAS }));
  const suma = (l, k) => redondear(l.reduce((s, x) => s + (x[k] ?? 0), 0));
  const n = 7;
  return {
    datosTxt,
    notaTxt,
    partes: [
      {
        nombre: `Por ${AGRUPAR[datos.filtros.agrupar].toLowerCase()}`,
        titulo: `Resumen por ${AGRUPAR[datos.filtros.agrupar].toLowerCase()}`,
        contenidoTxt: `Hoja 1 de ${n} · Horas-persona por subproceso, OP trabajadas, personas y trazos de cada ${AGRUPAR[datos.filtros.agrupar].toLowerCase()}`,
        columnas: [
          { clave: 'nombre', titulo: AGRUPAR[datos.filtros.agrupar], ancho: 18 },
          ...colsTipo,
          { clave: 'total', titulo: 'Total (h)', ancho: 9, formato: HORAS },
          { clave: 'ordenes', titulo: 'OP trabajadas', ancho: 8, formato: ENTERO },
          { clave: 'personas', titulo: 'Personas', ancho: 8, formato: ENTERO },
          { clave: 'trazos', titulo: 'Trazos', ancho: 8, formato: ENTERO },
          { clave: 'metrosTrazo', titulo: 'Metros de trazo', ancho: 9, formato: METROS },
        ],
        filas: datos.grupos,
        totales: {
          ...Object.fromEntries(SUBPROCESOS.map((t) => [t, suma(datos.grupos, t)])),
          total: totales.horasPersona,
          ordenes: totales.ordenes,
          personas: totales.personas,
          trazos: totales.trazos,
          metrosTrazo: totales.metrosTrazo,
        },
      },
      {
        nombre: 'Por subproceso',
        titulo: 'Por subproceso',
        contenidoTxt: `Hoja 2 de ${n} · Cuántas OP, cuántas personas y quiénes, y cuánto tiempo tomó cada subproceso`,
        columnas: [
          { clave: 'nombre', titulo: 'Subproceso', ancho: 12 },
          { clave: 'ordenes', titulo: 'OP', ancho: 7, formato: ENTERO },
          { clave: 'trazos', titulo: 'Trazos', ancho: 7, valor: (f) => (f.trazos === null ? '' : f.trazos), formato: ENTERO },
          { clave: 'personas', titulo: 'Personas', ancho: 8, formato: ENTERO },
          { clave: 'quienes', titulo: 'Quiénes', ancho: 30 },
          { clave: 'horasPersona', titulo: 'Horas-persona', ancho: 9, formato: HORAS },
          { clave: 'horasReales', titulo: 'Tiempo real (h)', ancho: 9, formato: HORAS },
          { clave: 'promedioOrden', titulo: 'Promedio por OP (h)', ancho: 9, formato: HORAS },
          { clave: 'minPrenda', titulo: 'Min-persona por prenda', ancho: 9, formato: HORAS },
        ],
        filas: datos.subprocesos.filter((s) => s.ordenes > 0 || s.trazos),
      },
      {
        nombre: 'Por trabajador',
        titulo: 'Por trabajador',
        contenidoTxt: `Hoja 3 de ${n} · Horas de cada persona en cada subproceso`,
        columnas: [
          { clave: 'nombre', titulo: 'Persona', ancho: 22, valor: (f) => lineas(f.nombre, f.cargo) },
          ...colsTipo,
          { clave: 'total', titulo: 'Total (h)', ancho: 9, formato: HORAS },
          { clave: 'dias', titulo: 'Días', ancho: 7, formato: ENTERO },
          { clave: 'promedioDia', titulo: 'Promedio por día (h)', ancho: 9, formato: HORAS },
          { clave: 'ordenes', titulo: 'OP', ancho: 7, formato: ENTERO },
          { clave: 'trazos', titulo: 'Trazos', ancho: 7, formato: ENTERO },
        ],
        filas: datos.trabajadores,
        totales: { ...Object.fromEntries(SUBPROCESOS.map((t) => [t, suma(datos.trabajadores, t)])), total: totales.horasPersona },
      },
      {
        nombre: 'Por OP',
        titulo: 'Por OP',
        contenidoTxt: `Hoja 4 de ${n} · Cada orden de trabajo con su tiempo completo, personas, trazos, prendas y tela usada`,
        columnas: [
          { clave: 'op', titulo: 'OP · referencia', ancho: 14, valor: (f) => lineas(`${f.op} · ${f.referencia}`, f.estado) },
          ...colsTipo,
          { clave: 'horasPersona', titulo: 'Horas-persona', ancho: 9, formato: HORAS },
          { clave: 'personas', titulo: 'Personas', ancho: 8, formato: ENTERO },
          { clave: 'trazos', titulo: 'Trazos', ancho: 7, valor: (f) => (f.tieneHoja ? f.trazos : ''), formato: ENTERO },
          { clave: 'prendas', titulo: 'Prendas', ancho: 8, valor: (f) => (f.prendas ? lineas(String(f.prendas), f.origenPrendas) : '') },
          { clave: 'minPrenda', titulo: 'Min-persona por prenda', ancho: 9, formato: HORAS },
          { clave: 'metrosUsados', titulo: 'Metros usados', ancho: 9, formato: METROS },
        ],
        filas: datos.ordenes,
        totales: { ...Object.fromEntries(SUBPROCESOS.map((t) => [t, suma(datos.ordenes, t)])), horasPersona: suma(datos.ordenes, 'horasPersona'), metrosUsados: totales.metrosUsados },
      },
      {
        nombre: 'Personas por OP',
        titulo: 'Personas por OP',
        contenidoTxt: `Hoja 5 de ${n} · Quién hizo cada subproceso de cada OP y cuánto trabajó`,
        columnas: [
          { clave: 'op', titulo: 'OP · referencia', ancho: 16, valor: (f) => `${f.op} · ${f.referencia}` },
          { clave: 'subproceso', titulo: 'Subproceso', ancho: 12 },
          { clave: 'nombre', titulo: 'Persona', ancho: 24, valor: (f) => lineas(f.nombre, f.cargo) },
          { clave: 'horas', titulo: 'Horas', ancho: 9, formato: HORAS },
        ],
        filas: datos.personasOrden,
      },
      {
        nombre: 'Personas por subproceso',
        titulo: 'Personas por subproceso',
        contenidoTxt: `Hoja 6 de ${n} · Cuántas personas hicieron cada subproceso en cada OP`,
        columnas: [
          { clave: 'op', titulo: 'OP · referencia', ancho: 16, valor: (f) => `${f.op} · ${f.referencia}` },
          ...SUBPROCESOS.map((tipo) => ({ clave: `p_${tipo}`, titulo: `Personas en ${NOMBRE_SUBPROCESO[tipo]}`, ancho: 10, formato: ENTERO })),
          { clave: 'personas', titulo: 'Personas distintas', ancho: 10, formato: ENTERO },
        ],
        filas: datos.ordenes,
      },
      {
        nombre: 'Tela fuera de orden',
        titulo: 'Rollos fuera de la orden',
        contenidoTxt: `Hoja 7 de ${n} · Rollos de una tela que no estaba en la ficha, con quién lo autorizó`,
        columnas: [
          { clave: 'op', titulo: 'OP · referencia', ancho: 14, valor: (f) => `${f.op} · ${f.referencia}` },
          { clave: 'rollo', titulo: 'Rollo', ancho: 10 },
          { clave: 'tela', titulo: 'Tela del rollo', ancho: 18 },
          { clave: 'nombre', titulo: 'Autorizó', ancho: 18, valor: (f) => lineas(f.nombre, `C.C. ${f.cedula}`) },
          { clave: 'motivo', titulo: 'Motivo', ancho: 22 },
          { clave: 'fecha', titulo: 'Fecha', ancho: 14, valor: (f) => formatoFechaHora(f.fecha) },
        ],
        filas: datos.autorizaciones,
        vacio: 'No se usó ningún rollo fuera de la orden.',
      },
    ],
  };
}

/** Libro de Excel del reporte (Buffer). */
export async function excelCortes(datos) {
  const { datosTxt, notaTxt, partes } = partesCortes(datos);
  const { libro, logo } = await nuevoLibro(NOMBRE_REPORTE, `Cortes del ${datos.filtros.periodo.desde} al ${datos.filtros.periodo.hasta}`);
  for (const p of partes) agregarHoja(libro, { vacio: VACIO, ...p, logo, nombreReporte: NOMBRE_REPORTE, datosTxt, notaTxt });
  return bufferDeLibro(libro);
}

/** El mismo reporte en PDF (Buffer). */
export async function pdfCortes(datos) {
  const { datosTxt, notaTxt, partes } = partesCortes(datos);
  const contenido = partes.flatMap((p, i) => [
    encabezadoPdf({ nombreReporte: NOMBRE_REPORTE, contenidoTxt: p.contenidoTxt.replace(/^Hoja/, 'Parte'), datosTxt, notaTxt, saltoAntes: i > 0 }),
    tablaPdf({ vacio: VACIO, ...p }),
  ]);
  return generarPdf({ nombreReporte: NOMBRE_REPORTE, asunto: `Cortes del ${datos.filtros.periodo.desde} al ${datos.filtros.periodo.hasta}`, contenido });
}

/** Nombre del archivo, ej. "reporte-cortes-2026-12-01-a-2026-12-31.xlsx" (o .pdf). */
export const nombreArchivo = (periodo, extension = 'xlsx') => `reporte-cortes-${periodo.desde}-a-${periodo.hasta}.${extension}`;
