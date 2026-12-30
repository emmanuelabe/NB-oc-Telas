// Costos: valor del minuto (tabla "ajustes") y hojas de costos ("hojas_costo" y "precios_costo").
import { prisma } from '@/lib/prisma';
import { fechaHoy } from '@/lib/formato';
import { normal, numeroFicha } from '@/lib/stock-tela';
import { eliminarImagen } from '@/lib/uploads';
import { NOMBRE_SUBPROCESO, segundosPersona, sinPrecios } from '@/lib/trabajo';
import { fichaParaImprimir } from '@/lib/ficha';
import { FILAS_COSTO, resumenConfeccion } from '@/lib/confeccion';
import { cambiosDeHoja, enPesos, escribir, hojaCompleta, INSUMOS_FIJOS, leerCantidad, leerPrecio, PARAMETROS_INICIALES, PROCESOS_HOJA, totalesHoja, valorMinuto } from '@/lib/costos';
import { obtenerOrdenTrabajo } from '@/modules/ordenes-trabajo/service';
import { entradasDeHoja, obtenerOrdenCorte } from '@/modules/ordenes-corte/service';
import { obtenerConfeccion } from '@/modules/confeccion/service';

const CLAVE = 'costos_parametros';
const r2 = (n) => Math.round(n * 100) / 100;
/** Textos de la ficha, al largo que cabe en la hoja. */
const corto = (t, max) => String(t ?? '').trim().slice(0, max).trim();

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

  // Metros por prenda contando todas las de la referencia: si un color va solo en una parte, pesa esa parte.
  // Así la suma de las telas es lo que cuesta una prenda, venga en uno o en varios colores.
  const consumoDe = (t) => {
    const teorico = numeroFicha(t.promedioTeorico);
    const colores = f.telas.filter((x) => x.tela && normal(x.tela) === normal(t.tela));
    if (t.extendidos > 0 && unidades) {
      const parte = t.prendas && t.prendas < unidades ? ` en ${t.prendas} de las ${unidades} prendas (${t.promedioReal} m cada una)` : '';
      return { consumo: Math.round((t.extendidos / unidades) * 1000) / 1000, nota: `Consumo real de Corte${parte}` };
    }
    if (colores.some((x) => x.extendidos > 0)) return { consumo: 0, nota: 'Este color no se extendió en Corte' };
    if (colores.length > 1 && teorico) return { consumo: Math.round((teorico / colores.length) * 1000) / 1000, nota: `Consumo teórico de Diseño, repartido entre ${colores.length} colores` };
    return { consumo: teorico, nota: teorico ? 'Consumo teórico de Diseño' : '' };
  };
  const materiaPrima = f.telas.filter((t) => t.tela).map((t, i) => {
    const enTabla = (orden.precios ?? []).find((p) => normal(p.tela) === normal(t.tela));
    const delPedido = leerPrecio(t.precio);
    const deFicha = leerPrecio(orden.telas[i]?.precio) ?? leerPrecio(enTabla?.precio);
    const p = delPedido ?? deFicha;
    const { consumo, nota } = consumoDe(t);
    return {
      codigo: '',
      descripcion: corto([t.tela, t.color].filter(Boolean).join(' '), 200),
      ancho: corto(t.ancho, 30),
      consumo,
      precio: p?.precio ?? null,
      nota: [
        nota,
        p ? `${p.varios ? 'promedio de varios precios' : 'precio'} ${delPedido ? 'del pedido' : 'de la ficha'}` : '',
      ].filter(Boolean).join(' · '),
    };
  });

  const deFicha = f.insumos.filter((i) => i.insumo).map((i) => ({
    codigo: '',
    descripcion: corto([i.insumo, i.medida].filter(Boolean).join(' '), 200),
    consumo: leerCantidad(i.cantidad),
    precio: precioGuardado('INSUMO', [i.insumo, i.medida].filter(Boolean).join(' ')),
    nota: i.cantidad && leerCantidad(i.cantidad) === null ? corto(`La ficha dice: ${i.cantidad}`, 300) : '',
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
      // Como en la hoja de la empresa: consumo 1 y, en el precio, lo que vale el proceso en una prenda.
      const minutos = Math.round((t.minutos / unidades) * 1000) / 1000;
      const valor = minuto[t.area].total;
      return {
        ...base,
        descripcion: '',
        consumo: 1,
        precio: valor === null ? null : r2(minutos * valor),
        porTiempo: true,
        nota: corto(`${t.que.join(', ')}: ${Math.round(t.minutos).toLocaleString('es-CO')} minutos-persona en ${unidades} prendas = ${escribir(minutos)} min por prenda${valor === null ? '' : ` × ${enPesos(valor)} el minuto`}`, 300),
      };
    }
    return { ...base, descripcion: '', consumo: 1, precio: precioGuardado('PROCESO', tipo), porTiempo: false, nota: !t ? '' : t.minutos > 0 ? 'Tiene tiempo, pero no se sabe cuántas prendas son' : 'Sin tiempo registrado' };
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

/** { calculada, guardada, cambios, guardadaEn, guardadaPor } o null si Corte no ha terminado la referencia. */
export async function obtenerHojaCosto(id) {
  const [calculada, h] = await Promise.all([
    calcularHoja(id),
    prisma.hojaCosto.findUnique({ where: { ordenTrabajoId: id }, include: { usuario: { select: { nombre: true } } } }),
  ]);
  if (!calculada) return null;
  const { op, referencia, descripcion, dibujo } = calculada;
  return {
    cambios: h ? cambiosDeHoja(h.datos, calculada) : [],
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
  const previa = await prisma.hojaCosto.findUnique({ where: { ordenTrabajoId }, select: { datos: true } });
  const costoPrenda = totalesHoja(datos).prenda;
  const valores = { datos, costoPrenda, completa: hojaCompleta(datos), usuarioId };
  const precios = new Map();
  for (const f of datos.insumos) if (f.precio !== null && f.descripcion) precios.set(`INSUMO|${normal(f.descripcion).slice(0, 120)}`, f.precio);
  // De los procesos solo el precio por prenda completa.
  for (const f of datos.procesos) if (f.precio !== null && !f.porTiempo && f.consumo === 1) precios.set(`PROCESO|${normal(f.tipo).slice(0, 120)}`, f.precio);
  await prisma.$transaction([
    prisma.hojaCosto.upsert({ where: { ordenTrabajoId }, update: valores, create: { ordenTrabajoId, ...valores } }),
    ...[...precios].map(([clave, precio]) => {
      const [tipo, nombre] = clave.split(/\|(.*)/s);
      return prisma.precioCosto.upsert({ where: { tipo_nombre: { tipo, nombre } }, update: { precio }, create: { tipo, nombre, precio } });
    }),
  ]);
  // La foto que se cambió ya no la usa nadie.
  if (previa?.datos.foto && previa.datos.foto !== datos.foto) await eliminarImagen(previa.datos.foto);
  return { ok: true };
}
