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
import { TALLAS_CORTE, totalesPorTalla, totalColor, metrosExtendidos } from '@/lib/corte';
import { redondear } from '@/lib/reglas';
import { lineas, METROS, ENTERO, HORAS, MINUTOS } from './comun';

const CONSUMO = '0.000'; // metros por prenda, con 3 decimales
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

const normal = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase();
const n0 = (v) => num(v) ?? 0;
const textoMetros = (v) => String(redondear(v)).replace('.', ',');

/**
 * Lo que dice la hoja de corte de una orden (los datos reales del final): trazos y su largo, capas,
 * metros extendidos (capas × largo de cada trazo), metros entregados, retazos, sesgos, sobrante o
 * faltante, prendas cortadas por talla y consumo real por prenda. Sin hoja, todo en cero.
 */
function hojaDe(hoja) {
  const trazosHoja = [...(hoja?.trazos ?? [])].sort((a, b) => a.numero - b.numero);
  // Para los metros extendidos, cada trazo va en su posición (trazo 1 = capas[0]…).
  const porPosicion = [];
  for (const t of trazosHoja) porPosicion[t.numero - 1] = { largo: n0(t.largo) };
  const reales = trazosHoja.filter((t) => n0(t.largo) > 0);
  const tendidos = hoja?.tendidos ?? [];
  const suma = (f) => redondear(tendidos.reduce((s, t) => s + f(t), 0));
  const capasDe = (t) => (Array.isArray(t.capas) ? t.capas : []).reduce((a, c) => a + n0(c), 0);
  const extendidos = suma((t) => metrosExtendidos(t.capas ?? [], porPosicion));
  const entregados = suma((t) => n0(t.metros));
  const retazos = suma((t) => n0(t.retazo));
  const sesgos = suma((t) => n0(t.sesgo));
  const cortado = totalesPorTalla(hoja?.colores ?? []);
  return {
    trazos: reales.length,
    metrosTrazo: redondear(reales.reduce((s, t) => s + n0(t.largo), 0)),
    largos: reales.map((t) => `T${t.numero}: ${textoMetros(n0(t.largo))} m`).join(' · '),
    capas: suma(capasDe),
    extendidos,
    entregados,
    retazos,
    sesgos,
    diferencia: tendidos.length ? redondear(extendidos + retazos + sesgos - entregados) : null,
    cortadas: cortado.total,
    porTalla: cortado.porTalla,
    consumo: cortado.total > 0 && extendidos > 0 ? Math.round((extendidos / cortado.total) * 1000) / 1000 : null,
    telas: tendidos.length,
  };
}

/** Sobrante o faltante en texto: "Faltan 2 m" / "Sobran 1,5 m" / "Exacto". */
export function textoDiferencia(dif) {
  if (dif === null || dif === undefined) return '';
  if (dif > 0) return `Faltan ${textoMetros(dif)} m`;
  if (dif < 0) return `Sobran ${textoMetros(-dif)} m`;
  return 'Exacto';
}

/**
 * Telas de la hoja de corte de una orden, agrupadas por tela y color: metros entregados, capas,
 * extendidos, retazos, sobrante/faltante, el promedio por prenda de la ficha y el real.
 */
function telasDe(orden) {
  const hoja = orden.ordenCorte;
  if (!hoja) return [];
  const trazos = [];
  for (const t of hoja.trazos) trazos[t.numero - 1] = { largo: n0(t.largo) };
  const fichaTelas = Array.isArray(orden.telas) ? orden.telas : [];
  const grupos = new Map();
  for (const t of hoja.tendidos) {
    const k = `${normal(t.tela)}|${normal(t.color)}`;
    if (!grupos.has(k)) grupos.set(k, { tela: t.tela, color: t.color ?? '', lista: [] });
    grupos.get(k).lista.push(t);
  }
  const conTela = hoja.colores.some((c) => c.tela);
  return [...grupos.values()].map((g) => {
    const suma = (f) => redondear(g.lista.reduce((s, t) => s + f(t), 0));
    const extendidos = suma((t) => metrosExtendidos(t.capas ?? [], trazos));
    const entregados = suma((t) => n0(t.metros));
    const retazos = suma((t) => n0(t.retazo) + n0(t.sesgo));
    const prendas = hoja.colores
      .filter((c) => !conTela || (normal(c.tela) === normal(g.tela) && (!c.color || !g.color || normal(c.color) === normal(g.color))))
      .reduce((s, c) => s + totalColor(c.tallas), 0);
    const ficha = fichaTelas.find((f) => normal(f.tela) === normal(g.tela) && (!f.color || !g.color || normal(f.color) === normal(g.color)));
    return {
      ordenId: orden.id,
      op: orden.op,
      referencia: orden.referencia,
      tela: g.tela,
      color: g.color,
      enFicha: Boolean(ficha) || !fichaTelas.length,
      tendidos: g.lista.length,
      rollos: g.lista.reduce((s, t) => s + (t._count?.rollos ?? 0), 0),
      capas: suma((t) => (Array.isArray(t.capas) ? t.capas : []).reduce((a, c) => a + n0(c), 0)),
      entregados,
      extendidos,
      retazos,
      diferencia: redondear(extendidos + retazos - entregados),
      prendas,
      promedioTeorico: ficha?.promedioTeorico ? String(ficha.promedioTeorico) : '',
      consumo: prendas > 0 && extendidos > 0 ? Math.round((extendidos / prendas) * 1000) / 1000 : null,
    };
  });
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
          telas: true,
          ordenCorte: {
            select: {
              fecha: true,
              lotesDiferentes: true,
              trazos: { select: { numero: true, largo: true } },
              colores: { select: { tela: true, color: true, tallas: true } },
              tendidos: { orderBy: { posicion: 'asc' }, select: { tela: true, color: true, metros: true, capas: true, retazo: true, sesgo: true, _count: { select: { rollos: true } } } },
            },
          },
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
    const h = hojaDe(o.ordenCorte);
    const { trazos, metrosTrazo } = h;
    const prendasFicha = (Array.isArray(o.tallas) ? o.tallas : []).reduce((s, t) => s + (Number(t?.unidades) || 0), 0);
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
      descripcion: o.descripcion ?? '',
      fechaHoja: o.ordenCorte?.fecha ? o.ordenCorte.fecha.toISOString().slice(0, 10) : '',
      lotesDiferentes: Boolean(o.ordenCorte?.lotesDiferentes),
      largos: h.largos,
      capas: h.capas,
      extendidos: h.extendidos,
      entregados: h.entregados,
      retazos: h.retazos,
      sesgos: h.sesgos,
      diferencia: h.diferencia,
      cortadas: h.cortadas,
      prendasFicha,
      difPrendas: o.ordenCorte && prendasFicha ? h.cortadas - prendasFicha : null,
      consumo: h.consumo,
      porTalla: h.porTalla,
      numTelas: h.telas,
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

  // Telas de cada hoja y prendas por talla.
  const telasOrden = lista.flatMap(telasDe);
  const conHoja = ordenes.filter((o) => o.tieneHoja);
  const tallasUsadas = TALLAS_CORTE.filter((t) => conHoja.some((o) => o.porTalla[t] > 0));

  // Trazos que cuentan en el periodo: los de las órdenes cuyo Trazo terminó en el periodo.
  const trazosPeriodo = trazosTerminados
    .map((s) => ({ ...s, dia: diaColombia(s.terminadoEn), orden: porId.get(s.ordenTrabajoId) }))
    .filter((s) => s.orden)
    .map((s) => ({ ...s, ...hojaDe(s.orden.ordenCorte), personas: new Set(s.tramos.map((t) => t.cortadorId)) }));

  // ---- Por día, semana o mes ----
  const grupos = new Map();
  const grupo = (dia) => {
    const g = grupoDe(dia, agrupar);
    if (!grupos.has(g.clave)) grupos.set(g.clave, { ...g, tramos: [], ordenes: new Set(), personas: new Set(), trazos: 0, metrosTrazo: 0, ordenesTrazo: 0, capas: 0, extendidos: 0, cortadas: 0 });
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
    g.capas += s.capas;
    g.extendidos = redondear(g.extendidos + s.extendidos);
    g.cortadas += s.cortadas;
    g.ordenesTrazo += 1;
  }
  const filasGrupos = [...grupos.values()]
    .sort((a, b) => (a.clave < b.clave ? -1 : 1))
    .map((g) => {
      const fila = { clave: g.clave, nombre: g.nombre, ordenes: g.ordenes.size, personas: g.personas.size, trazos: g.trazos, metrosTrazo: g.metrosTrazo, ordenesTrazo: g.ordenesTrazo, capas: g.capas, extendidos: g.extendidos, cortadas: g.cortadas };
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
    hojas: conHoja.length,
    capas: conHoja.reduce((s, o) => s + o.capas, 0),
    extendidos: redondear(conHoja.reduce((s, o) => s + o.extendidos, 0)),
    entregados: redondear(conHoja.reduce((s, o) => s + o.entregados, 0)),
    retazos: redondear(conHoja.reduce((s, o) => s + o.retazos + o.sesgos, 0)),
    cortadas: conHoja.reduce((s, o) => s + o.cortadas, 0),
  };
  totales.diferencia = conHoja.length ? redondear(totales.extendidos + totales.retazos - totales.entregados) : null;
  totales.consumo = totales.cortadas > 0 && totales.extendidos > 0 ? Math.round((totales.extendidos / totales.cortadas) * 1000) / 1000 : null;

  return { filtros, cortadoresLista, totales, grupos: filasGrupos, subprocesos: filasSub, trabajadores, ordenes, personasOrden, autorizaciones, telasOrden, tallasUsadas };
}

// ---------- Descargas: Excel y PDF ----------

const NOMBRE_REPORTE = 'Reporte de cortes';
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
    'Horas-persona = suma de lo que trabajó cada persona',
    'Trazos = los de la hoja de corte',
    `Generado el ${formatoFechaHora(new Date())}`,
  ].join('  ·  ');
  const colsTipo = SUBPROCESOS.map((tipo) => ({ clave: tipo, titulo: `${NOMBRE_SUBPROCESO[tipo]}`, ancho: 9, formato: HORAS }));
  const suma = (l, k) => redondear(l.reduce((s, x) => s + (x[k] ?? 0), 0));
  const partes = [
      {
        nombre: `Por ${AGRUPAR[datos.filtros.agrupar].toLowerCase()}`,
        titulo: `Resumen por ${AGRUPAR[datos.filtros.agrupar].toLowerCase()}`,
        contenidoTxt: `Horas-persona por subproceso, OP trabajadas, personas y trazos de cada ${AGRUPAR[datos.filtros.agrupar].toLowerCase()}`,
        columnas: [
          { clave: 'nombre', titulo: AGRUPAR[datos.filtros.agrupar], ancho: 18 },
          ...colsTipo,
          { clave: 'total', titulo: 'Total', ancho: 9, formato: HORAS },
          { clave: 'ordenes', titulo: 'OP trabajadas', ancho: 8, formato: ENTERO },
          { clave: 'personas', titulo: 'Personas', ancho: 8, formato: ENTERO },
          { clave: 'trazos', titulo: 'Trazos', ancho: 8, formato: ENTERO },
          { clave: 'metrosTrazo', titulo: 'Metros de trazo', ancho: 9, formato: METROS },
          { clave: 'capas', titulo: 'Capas', ancho: 8, formato: ENTERO },
          { clave: 'extendidos', titulo: 'Metros extendidos', ancho: 10, formato: METROS },
          { clave: 'cortadas', titulo: 'Prendas cortadas', ancho: 9, formato: ENTERO },
        ],
        filas: datos.grupos,
        totales: {
          ...Object.fromEntries(SUBPROCESOS.map((t) => [t, suma(datos.grupos, t)])),
          total: totales.horasPersona,
          ordenes: totales.ordenes,
          personas: totales.personas,
          trazos: totales.trazos,
          metrosTrazo: totales.metrosTrazo,
          capas: suma(datos.grupos, 'capas'),
          extendidos: suma(datos.grupos, 'extendidos'),
          cortadas: suma(datos.grupos, 'cortadas'),
        },
      },
      {
        nombre: 'Por subproceso',
        titulo: 'Por subproceso',
        contenidoTxt: `Cuántas OP, cuántas personas y quiénes, y cuánto tiempo tomó cada subproceso`,
        columnas: [
          { clave: 'nombre', titulo: 'Subproceso', ancho: 12 },
          { clave: 'ordenes', titulo: 'OP', ancho: 7, formato: ENTERO },
          { clave: 'trazos', titulo: 'Trazos', ancho: 7, valor: (f) => (f.trazos === null ? '' : f.trazos), formato: ENTERO },
          { clave: 'personas', titulo: 'Personas', ancho: 8, formato: ENTERO },
          { clave: 'quienes', titulo: 'Quiénes', ancho: 30 },
          { clave: 'horasPersona', titulo: 'Horas-persona', ancho: 9, formato: HORAS },
          { clave: 'horasReales', titulo: 'Tiempo real', ancho: 9, formato: HORAS },
          { clave: 'promedioOrden', titulo: 'Promedio por OP', ancho: 9, formato: HORAS },
          { clave: 'minPrenda', titulo: 'Min-persona por prenda', ancho: 9, formato: MINUTOS },
        ],
        filas: datos.subprocesos.filter((s) => s.ordenes > 0 || s.trazos),
      },
      {
        nombre: 'Por trabajador',
        titulo: 'Por trabajador',
        contenidoTxt: `Horas de cada persona en cada subproceso`,
        columnas: [
          { clave: 'nombre', titulo: 'Persona', ancho: 22, valor: (f) => lineas(f.nombre, f.cargo) },
          ...colsTipo,
          { clave: 'total', titulo: 'Total', ancho: 9, formato: HORAS },
          { clave: 'dias', titulo: 'Días', ancho: 7, formato: ENTERO },
          { clave: 'promedioDia', titulo: 'Promedio por día', ancho: 9, formato: HORAS },
          { clave: 'ordenes', titulo: 'OP', ancho: 7, formato: ENTERO },
          { clave: 'trazos', titulo: 'Trazos', ancho: 7, formato: ENTERO },
        ],
        filas: datos.trabajadores,
        totales: { ...Object.fromEntries(SUBPROCESOS.map((t) => [t, suma(datos.trabajadores, t)])), total: totales.horasPersona },
      },
      {
        nombre: 'Por OP',
        titulo: 'Por OP',
        contenidoTxt: `Cada orden de trabajo con su tiempo completo, personas, trazos, prendas y tela usada`,
        columnas: [
          { clave: 'op', titulo: 'OP · referencia', ancho: 14, valor: (f) => lineas(`${f.op} · ${f.referencia}`, f.estado) },
          ...colsTipo,
          { clave: 'horasPersona', titulo: 'Horas-persona', ancho: 9, formato: HORAS },
          { clave: 'personas', titulo: 'Personas', ancho: 8, formato: ENTERO },
          { clave: 'trazos', titulo: 'Trazos', ancho: 7, valor: (f) => (f.tieneHoja ? f.trazos : ''), formato: ENTERO },
          { clave: 'prendas', titulo: 'Prendas', ancho: 8, valor: (f) => (f.prendas ? lineas(String(f.prendas), f.origenPrendas) : '') },
          { clave: 'minPrenda', titulo: 'Min-persona por prenda', ancho: 9, formato: MINUTOS },
          { clave: 'metrosUsados', titulo: 'Metros usados', ancho: 9, formato: METROS },
        ],
        filas: datos.ordenes,
        totales: { ...Object.fromEntries(SUBPROCESOS.map((t) => [t, suma(datos.ordenes, t)])), horasPersona: suma(datos.ordenes, 'horasPersona'), metrosUsados: totales.metrosUsados },
      },
      {
        nombre: 'Por referencia',
        titulo: 'Por referencia (hoja de corte)',
        contenidoTxt: 'Lo real de la hoja de corte de cada referencia: trazos, capas, metros extendidos, retazos, sobrante o faltante, prendas y consumo por prenda',
        columnas: [
          { clave: 'op', titulo: 'OP · referencia', ancho: 16, valor: (f) => lineas(`${f.op} · ${f.referencia}`, [f.estado, f.descripcion].filter(Boolean).join(' · ').slice(0, 80)) },
          { clave: 'fechaHoja', titulo: 'Fecha hoja', ancho: 10, soloExcel: true },
          { clave: 'trazos', titulo: 'Trazos', ancho: 7, formato: ENTERO },
          { clave: 'largos', titulo: 'Largo de cada trazo', ancho: 22, valor: (f) => (f.largos ? lineas(...f.largos.split(' · ')) : '') },
          { clave: 'metrosTrazo', titulo: 'Metros de trazo', ancho: 9, formato: METROS, soloExcel: true },
          { clave: 'capas', titulo: 'Capas', ancho: 7, formato: ENTERO },
          { clave: 'entregados', titulo: 'Metros de tela', ancho: 9, formato: METROS },
          { clave: 'extendidos', titulo: 'Metros extendidos', ancho: 10, formato: METROS },
          { clave: 'retazos', titulo: 'Retazos (m)', ancho: 9, valor: (f) => redondear(f.retazos + f.sesgos), formato: METROS },
          { clave: 'diferencia', titulo: 'Sobrante / faltante', ancho: 12, valor: (f) => textoDiferencia(f.diferencia) },
          { clave: 'cortadas', titulo: 'Prendas cortadas', ancho: 9, formato: ENTERO },
          { clave: 'prendasFicha', titulo: 'Prendas en la ficha', ancho: 9, valor: (f) => f.prendasFicha || '', formato: ENTERO, soloExcel: true },
          { clave: 'difPrendas', titulo: 'Diferencia prendas', ancho: 9, valor: (f) => (f.difPrendas === null ? '' : f.difPrendas), formato: ENTERO, soloExcel: true },
          { clave: 'consumo', titulo: 'Metros por prenda', ancho: 9, formato: CONSUMO },
        ],
        filas: datos.ordenes.filter((o) => o.tieneHoja),
        totales: {
          trazos: totales.trazos,
          capas: totales.capas,
          entregados: totales.entregados,
          extendidos: totales.extendidos,
          retazos: totales.retazos,
          diferencia: textoDiferencia(totales.diferencia),
          cortadas: totales.cortadas,
          consumo: totales.consumo ?? '',
        },
        vacio: 'Ninguna orden tiene hoja de corte todavía con estos filtros.',
      },
      {
        nombre: 'Telas por OP',
        titulo: 'Telas por OP',
        contenidoTxt: 'Cada tela de cada hoja de corte: metros de tela, capas, extendidos, retazos, sobrante o faltante y consumo por prenda contra el de la ficha',
        columnas: [
          { clave: 'op', titulo: 'OP · referencia', ancho: 14, valor: (f) => `${f.op} · ${f.referencia}` },
          { clave: 'tela', titulo: 'Tela', ancho: 16, valor: (f) => lineas(`${f.tela}${f.color ? ` · ${f.color}` : ''}`, f.enFicha ? '' : 'No está en la ficha') },
          { clave: 'rollos', titulo: 'Rollos', ancho: 7, formato: ENTERO, soloExcel: true },
          { clave: 'capas', titulo: 'Capas', ancho: 7, formato: ENTERO },
          { clave: 'entregados', titulo: 'Metros de tela', ancho: 9, formato: METROS },
          { clave: 'extendidos', titulo: 'Metros extendidos', ancho: 10, formato: METROS },
          { clave: 'retazos', titulo: 'Retazos (m)', ancho: 9, formato: METROS },
          { clave: 'diferencia', titulo: 'Sobrante / faltante', ancho: 12, valor: (f) => textoDiferencia(f.diferencia) },
          { clave: 'prendas', titulo: 'Prendas', ancho: 8, formato: ENTERO },
          { clave: 'promedioTeorico', titulo: 'Promedio ficha (m)', ancho: 9 },
          { clave: 'consumo', titulo: 'Consumo real (m por prenda)', ancho: 10, formato: CONSUMO },
        ],
        filas: datos.telasOrden,
        vacio: 'Ninguna orden tiene hoja de corte todavía con estos filtros.',
      },
      {
        nombre: 'Tallas por OP',
        titulo: 'Prendas por talla',
        contenidoTxt: 'Prendas cortadas de cada talla en cada hoja de corte',
        columnas: [
          { clave: 'op', titulo: 'OP · referencia', ancho: 16, valor: (f) => `${f.op} · ${f.referencia}` },
          ...datos.tallasUsadas.map((t) => ({ clave: `t_${t}`, titulo: t, ancho: 7, valor: (f) => f.porTalla[t] || '', formato: ENTERO })),
          { clave: 'cortadas', titulo: 'Total', ancho: 8, formato: ENTERO },
        ],
        filas: datos.ordenes.filter((o) => o.tieneHoja),
        totales: {
          ...Object.fromEntries(datos.tallasUsadas.map((t) => [`t_${t}`, datos.ordenes.reduce((s, o) => s + (o.tieneHoja ? o.porTalla[t] : 0), 0)])),
          cortadas: totales.cortadas,
        },
        vacio: 'Ninguna orden tiene hoja de corte todavía con estos filtros.',
      },
      {
        nombre: 'Personas por OP',
        titulo: 'Personas por OP',
        contenidoTxt: `Quién hizo cada subproceso de cada OP y cuánto trabajó`,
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
        contenidoTxt: `Cuántas personas hicieron cada subproceso en cada OP`,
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
        contenidoTxt: `Rollos de una tela que no estaba en la ficha, con quién lo autorizó`,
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
  ];
  partes.forEach((p, i) => (p.contenidoTxt = `Hoja ${i + 1} de ${partes.length} · ${p.contenidoTxt}`));
  return { datosTxt, notaTxt, partes };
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
    // En el PDF (hoja carta) no caben todas las columnas: las marcadas soloExcel solo van en el Excel.
    tablaPdf({ vacio: VACIO, ...p, columnas: p.columnas.filter((c) => !c.soloExcel) }),
  ]);
  return generarPdf({ nombreReporte: NOMBRE_REPORTE, asunto: `Cortes del ${datos.filtros.periodo.desde} al ${datos.filtros.periodo.hasta}`, contenido });
}

/** Nombre del archivo, ej. "reporte-cortes-2026-12-01-a-2026-12-31.xlsx" (o .pdf). */
export const nombreArchivo = (periodo, extension = 'xlsx') => `reporte-cortes-${periodo.desde}-a-${periodo.hasta}.${extension}`;
