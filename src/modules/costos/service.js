// Costos: valor del minuto (tabla "ajustes") y hojas de costos ("hojas_costo" y "precios_costo").
import { prisma } from '@/lib/prisma';
import { fechaHoy } from '@/lib/formato';
import { normal, numeroFicha } from '@/lib/stock-tela';
import { NOMBRE_SUBPROCESO, segundosPersona, sinPrecios } from '@/lib/trabajo';
import { fichaParaImprimir } from '@/lib/ficha';
import { FILAS_COSTO, resumenConfeccion } from '@/lib/confeccion';
import { hojaCompleta, INSUMOS_FIJOS, leerCantidad, leerPrecio, PARAMETROS_INICIALES, PROCESOS_HOJA, totalesHoja, valorMinuto } from '@/lib/costos';
import { obtenerOrdenTrabajo } from '@/modules/ordenes-trabajo/service';
import { entradasDeHoja, obtenerOrdenCorte } from '@/modules/ordenes-corte/service';
import { obtenerConfeccion } from '@/modules/confeccion/service';

const CLAVE = 'costos_parametros';

/** Datos con que se calcula el valor del minuto (los guardados, o los de ley para empezar). */
export async function leerParametros() {
  const a = await prisma.ajuste.findUnique({ where: { clave: CLAVE } });
  if (!a) return { ...PARAMETROS_INICIALES, guardado: false };
  const p = JSON.parse(a.valor);
  return { ...PARAMETROS_INICIALES, ...p, aportes: { ...PARAMETROS_INICIALES.aportes, ...p.aportes }, guardado: true };
}

export async function guardarParametros(datos) {
  const valor = JSON.stringify(datos);
  await prisma.ajuste.upsert({ where: { clave: CLAVE }, update: { valor }, create: { clave: CLAVE, valor } });
}

/** Referencias que ya salieron de Corte, con su hoja de costos si la tienen. */
export async function listarCostos({ busqueda = '' } = {}) {
  const contiene = { contains: busqueda, mode: 'insensitive' };
  const lista = await prisma.ordenTrabajo.findMany({
    where: { estado: 'FINALIZADA', ...(busqueda ? { OR: [{ op: contiene }, { referencia: contiene }, { descripcion: contiene }] } : {}) },
    orderBy: [{ finalizadaEn: 'desc' }, { id: 'desc' }],
    take: 100,
    select: {
      id: true, op: true, referencia: true, descripcion: true,
      confeccion: { select: { estado: true } },
      hojaCosto: { select: { costoPrenda: true, completa: true, actualizadoEn: true } },
    },
  });
  return lista.map((o) => ({
    id: o.id, op: o.op, referencia: o.referencia, descripcion: o.descripcion ?? '',
    confeccion: o.confeccion?.estado ?? 'POR_INICIAR',
    hoja: o.hojaCosto && { costoPrenda: Number(o.hojaCosto.costoPrenda), completa: o.hojaCosto.completa, actualizadoEn: o.hojaCosto.actualizadoEn.toISOString() },
  }));
}

/** Arma la hoja con lo que hay hoy en la app: consumos y precios reales, tiempos y valor del minuto. */
async function calcularHoja(id) {
  const orden = await obtenerOrdenTrabajo(id);
  if (orden?.estado !== 'FINALIZADA') return null;
  const [hojaCorte, entradas, confeccion, parametros, guardados] = await Promise.all([
    orden.ordenCorte ? obtenerOrdenCorte(orden.ordenCorte.id) : null,
    orden.ordenCorte ? entradasDeHoja(orden.ordenCorte.id) : null,
    obtenerConfeccion(id),
    leerParametros(),
    prisma.precioCosto.findMany(),
  ]);
  const precioGuardado = (tipo, nombre) => {
    const p = guardados.find((x) => x.tipo === tipo && x.nombre === normal(nombre).slice(0, 120));
    return p ? Number(p.precio) : null;
  };
  // Sin los precios escritos en la ficha quedan los del pedido de cada rollo, que son los que se pagaron.
  const f = fichaParaImprimir(sinPrecios(orden), hojaCorte, null, entradas);
  const unidades = f.totalUnidades || null;

  const materiaPrima = f.telas.filter((t) => t.tela).map((t, i) => {
    const enTabla = (orden.precios ?? []).find((p) => normal(p.tela) === normal(t.tela));
    const delPedido = leerPrecio(t.precio);
    const deFicha = leerPrecio(orden.telas[i]?.precio) ?? leerPrecio(enTabla?.precio);
    const p = delPedido ?? deFicha;
    const real = numeroFicha(t.promedioReal);
    return {
      codigo: '',
      descripcion: [t.tela, t.color].filter(Boolean).join(' '),
      ancho: String(t.ancho ?? ''),
      consumo: real ?? numeroFicha(t.promedioTeorico),
      precio: p?.precio ?? null,
      nota: [
        real ? 'Consumo real de Corte' : t.promedioTeorico ? 'Consumo teórico de Diseño' : '',
        p ? `${p.varios ? 'promedio de varios precios' : 'precio'} ${delPedido ? 'del pedido' : 'de la ficha'}` : '',
      ].filter(Boolean).join(' · '),
    };
  });

  const deFicha = f.insumos.filter((i) => i.insumo).map((i) => ({
    codigo: '',
    descripcion: [i.insumo, i.medida].filter(Boolean).join(' '),
    consumo: leerCantidad(i.cantidad),
    precio: precioGuardado('INSUMO', [i.insumo, i.medida].filter(Boolean).join(' ')),
    nota: i.cantidad && leerCantidad(i.cantidad) === null ? `La ficha dice: ${i.cantidad}` : '',
  }));
  const letras = (t) => normal(t).replace(/[^A-Z0-9]/g, '');
  const fijos = INSUMOS_FIJOS.filter((x) => !deFicha.some((i) => letras(i.descripcion).startsWith(letras(x.descripcion))))
    .map((x) => ({ codigo: '', ...x, precio: precioGuardado('INSUMO', x.descripcion), nota: '' }));

  // Procesos: con tiempo registrado, minutos por prenda × valor del minuto; sin tiempo, precio por prenda.
  const minuto = { CORTE: valorMinuto(parametros, 'CORTE'), CONFECCION: valorMinuto(parametros, 'CONFECCION') };
  const minutosCorte = (tipos) => orden.subprocesos.filter((s) => tipos.includes(s.tipo)).reduce((t, s) => t + segundosPersona(s.tramos) / 60, 0);
  const deCorte = orden.subprocesos.map((s) => s.tipo).filter((t) => t !== 'TRAZO');
  const porFila = confeccion?.confeccion ? resumenConfeccion(confeccion.confeccion.sesiones).porFila : {};
  const nombresFila = (fila) => [...new Set((confeccion?.confeccion?.sesiones ?? []).filter((s) => s.proceso.filaCosto === fila).map((s) => s.proceso.nombre))];
  const tiempos = {
    TRAZO: { area: 'CORTE', minutos: minutosCorte(['TRAZO']), que: ['Trazo'] },
    CORTE: { area: 'CORTE', minutos: minutosCorte(deCorte), que: deCorte.map((t) => NOMBRE_SUBPROCESO[t]) },
    ...Object.fromEntries(Object.keys(FILAS_COSTO).map((fila) => [fila, { area: 'CONFECCION', minutos: porFila[fila] ?? 0, que: nombresFila(fila) }])),
  };
  const usadas = new Set();
  const procesos = Object.entries(PROCESOS_HOJA).map(([clave, tipo]) => {
    const t = tiempos[clave];
    const base = { tipo, clave, proveedor: 'DUMESA' };
    if (t?.minutos > 0 && unidades) {
      usadas.add(t.area);
      return { ...base, descripcion: `Minutos por prenda (${t.que.join(', ')})`, consumo: Math.round((t.minutos / unidades) * 1000) / 1000, precio: minuto[t.area].total, porTiempo: true, nota: `${Math.round(t.minutos).toLocaleString('es-CO')} minutos-persona en ${unidades} prendas` };
    }
    return { ...base, descripcion: '', consumo: 1, precio: precioGuardado('PROCESO', tipo), porTiempo: false, nota: t ? 'Sin tiempo registrado' : '' };
  });

  return {
    op: orden.op,
    referencia: orden.referencia,
    descripcion: orden.descripcion,
    dibujo: orden.imagenes.find((i) => i.tipo === 'frente')?.url ?? null,
    fecha: fechaHoy(),
    segmento: 'LINEA',
    categoria: confeccion?.confeccion?.categoria?.toUpperCase() ?? '',
    unidades,
    materiaPrima,
    insumos: [...deFicha, ...fijos],
    procesos,
    // Áreas usadas en la hoja cuyo valor del minuto todavía no tiene todos los datos reales.
    minutoIncompleto: [...usadas].some((a) => minuto[a].faltan.length > 0),
    confeccionTerminada: confeccion?.confeccion?.estado === 'TERMINADA',
  };
}

/** { calculada, guardada, guardadaEn, guardadaPor } o null si Corte no ha terminado la referencia. */
export async function obtenerHojaCosto(id) {
  const [calculada, h] = await Promise.all([
    calcularHoja(id),
    prisma.hojaCosto.findUnique({ where: { ordenTrabajoId: id }, include: { usuario: { select: { nombre: true } } } }),
  ]);
  if (!calculada) return null;
  const { op, referencia, descripcion, dibujo } = calculada;
  return {
    calculada,
    guardada: h ? { ...h.datos, op, referencia, descripcion, dibujo } : null,
    guardadaEn: h?.actualizadoEn.toISOString() ?? null,
    guardadaPor: h?.usuario.nombre ?? null,
  };
}

/** Guarda la hoja con los valores que se ven, y recuerda los precios para proponerlos en la siguiente. */
export async function guardarHojaCosto(ordenTrabajoId, datos, usuarioId) {
  const orden = await prisma.ordenTrabajo.findUnique({ where: { id: ordenTrabajoId }, select: { estado: true } });
  if (orden?.estado !== 'FINALIZADA') return { ok: false, error: 'Corte todavía no termina esta orden' };
  const costoPrenda = totalesHoja(datos).prenda;
  const valores = { datos, costoPrenda, completa: hojaCompleta(datos), usuarioId };
  const precios = new Map();
  for (const f of datos.insumos) if (f.precio !== null && f.descripcion) precios.set(`INSUMO|${normal(f.descripcion).slice(0, 120)}`, f.precio);
  for (const f of datos.procesos) if (f.precio !== null && !f.porTiempo) precios.set(`PROCESO|${normal(f.tipo).slice(0, 120)}`, f.precio);
  await prisma.$transaction([
    prisma.hojaCosto.upsert({ where: { ordenTrabajoId }, update: valores, create: { ordenTrabajoId, ...valores } }),
    ...[...precios].map(([clave, precio]) => {
      const [tipo, nombre] = clave.split(/\|(.*)/s);
      return prisma.precioCosto.upsert({ where: { tipo_nombre: { tipo, nombre } }, update: { precio }, create: { tipo, nombre, precio } });
    }),
  ]);
  return { ok: true };
}
