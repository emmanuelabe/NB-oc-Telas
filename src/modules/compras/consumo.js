// Consumo para compras: promedio por referencia y lo que conviene pedir para la quincena o el mes.
import { prisma } from '@/lib/prisma';
import { extendidosDe } from '@/lib/corte';
import { fichaParaImprimir } from '@/lib/ficha';
import { normal, numeroFicha } from '@/lib/stock-tela';
import { buscarTelas, telasDeFicha } from '@/lib/telas-ficha';
import { tallasDeHoja } from '@/lib/tallas';
import { insumosDeOrden, partePorTela, PERIODOS, porComprar, r2 } from '@/lib/consumo';
import { existenciasTelas } from '@/modules/inventario/service';
import { sinPrecios } from '@/lib/trabajo';

const CAMPOS = {
  id: true, op: true, referencia: true, descripcion: true, estado: true, tallas: true, telas: true, insumos: true, finalizadaEn: true,
  ordenCorte: {
    select: {
      id: true,
      colores: { orderBy: { posicion: 'asc' }, select: { tela: true, color: true, tallas: true } },
      trazos: { orderBy: { numero: 'asc' }, select: { largo: true } },
      tendidos: { orderBy: { posicion: 'asc' }, select: { tela: true, color: true, metros: true, capas: true, retazo: true, sesgo: true, extendidosReal: true, diferenciaReal: true } },
    },
  },
};

/** Última compra de cada tela: { [telaId]: { precio, composicion, ancho, proveedorId, proveedor } } */
export async function ultimasCompras(telaIds = null) {
  const filas = await prisma.ordenCompraDetalle.findMany({
    where: { orden: { estado: { not: 'ANULADA' } }, ...(telaIds ? { telaId: { in: telaIds } } : {}) },
    orderBy: [{ telaId: 'asc' }, { id: 'desc' }],
    distinct: ['telaId'],
    select: { telaId: true, precioUnitario: true, composicion: true, ancho: true, orden: { select: { proveedor: { select: { id: true, nombre: true, activo: true } } } } },
  });
  return Object.fromEntries(filas.map((f) => [f.telaId, {
    precio: Number(f.precioUnitario),
    composicion: f.composicion ?? '',
    ancho: f.ancho === null ? '' : String(f.ancho),
    proveedorId: f.orden.proveedor.activo ? f.orden.proveedor.id : null,
    proveedor: f.orden.proveedor.nombre,
  }]));
}

/** { periodo, desde, telas, insumos, referencias, sinPrendas, abiertas, cortadas } */
export async function consumoParaCompras(clave = 'quincena', ahora = new Date()) {
  const periodo = PERIODOS[clave] ?? PERIODOS.quincena;
  const desde = new Date(ahora.getTime() - periodo.dias * 86400000);
  const [cortadas, abiertas, todasLasTelas, enCamino, compras, sacados] = await Promise.all([
    prisma.ordenTrabajo.findMany({ where: { estado: 'FINALIZADA', finalizadaEn: { gte: desde }, ordenCorte: { isNot: null } }, select: CAMPOS }),
    prisma.ordenTrabajo.findMany({ where: { estado: { in: ['PENDIENTE', 'EN_PROCESO'] } }, select: CAMPOS }),
    existenciasTelas({ inactivas: true }),
    prisma.ordenCompraDetalle.findMany({ where: { orden: { estado: { in: ['PENDIENTE', 'POR_VERIFICAR'] } } }, select: { telaId: true, metraje: true } }),
    ultimasCompras(),
    // Rollos que ya se llevó Corte para las órdenes abiertas: esa tela ya no hay que comprarla.
    prisma.salidaRollo.findMany({
      where: { ordenTrabajo: { estado: 'EN_PROCESO' } },
      select: { ordenTrabajoId: true, metrosAntes: true, metrosUsados: true, cerradoEn: true, recepcionRollo: { select: { detalle: { select: { ordenDetalle: { select: { telaId: true } } } } } }, rolloSinOc: { select: { telaId: true } } },
    }),
  ]);
  const existencias = todasLasTelas.filter((t) => t.activa);
  const referenciasEnUso = [...new Set([...cortadas, ...abiertas].map((o) => o.referencia))];
  // El promedio de cada referencia sale de todas las veces que se ha cortado, no solo del periodo.
  const anteriores = await prisma.ordenTrabajo.findMany({
    where: { estado: 'FINALIZADA', referencia: { in: referenciasEnUso }, ordenCorte: { isNot: null }, id: { notIn: cortadas.map((o) => o.id) } },
    select: CAMPOS,
  });

  // ---- Promedio por referencia ----
  const referencias = new Map();
  const deReferencia = (o) => {
    if (!referencias.has(o.referencia)) referencias.set(o.referencia, { referencia: o.referencia, descripcion: o.descripcion ?? '', cortes: 0, prendas: 0, abiertas: [], telas: new Map(), veces: [] });
    return referencias.get(o.referencia);
  };
  const claveTela = (tela, color) => `${normal(tela)}|${normal(color)}`;
  const filaTela = (r, tela, color) => {
    const k = claveTela(tela, color);
    if (!r.telas.has(k)) r.telas.set(k, { tela: [tela, color].filter(Boolean).join(' '), extendidos: 0, prendas: 0, teorico: null });
    return r.telas.get(k);
  };
  for (const o of [...cortadas, ...anteriores]) {
    const f = fichaParaImprimir(sinPrecios(o), { ...o.ordenCorte, cortadores: [] });
    const r = deReferencia(o);
    r.cortes += 1;
    r.prendas += f.totalUnidades ?? 0;
    const vez = { total: f.totalUnidades ?? 0, prendas: {} };
    r.veces.push(vez);
    for (const t of f.telas.filter((x) => normal(x.tela))) {
      const x = filaTela(r, t.tela, t.color);
      const real = t.extendidos > 0 ? numeroFicha(t.promedioReal) : null;
      x.teorico ??= numeroFicha(t.promedioTeorico);
      if (real) {
        x.extendidos += t.extendidos;
        x.prendas += t.extendidos / real;
        vez.prendas[claveTela(t.tela, t.color)] = t.prendas ?? 0;
      }
    }
  }
  const promedioReal = (referencia, tela, color) => {
    const x = referencias.get(referencia)?.telas.get(claveTela(tela, color));
    return x?.prendas ? x.extendidos / x.prendas : null;
  };

  // ---- Telas ----
  const telas = new Map();
  const deTela = (tela, color, hallada) => {
    // Una tela desactivada, escrita igual, es ella misma: no se suma a otro color de esa referencia.
    const escrita = todasLasTelas.filter((e) => claveTela(e.referencia, e.color) === claveTela(tela, color));
    const desactivada = escrita.some((e) => e.activa) ? null : escrita[0];
    const h = desactivada ?? (hallada === undefined ? buscarTelas(tela, color, existencias).elegida : hallada);
    const k = h ? `${h.referencia}|${h.color}` : `?|${normal(tela)}|${normal(color)}`;
    if (!telas.has(k)) {
      const suyas = desactivada ? [desactivada] : h ? existencias.filter((e) => e.referencia === h.referencia && (!h.color || e.color === h.color)) : [];
      const ids = suyas.map((e) => e.id);
      telas.set(k, {
        clave: k,
        id: ids.length === 1 && !desactivada ? ids[0] : null,
        tela: h?.referencia ?? tela,
        color: h ? h.color : color,
        enInventario: Boolean(h),
        variosColores: ids.length > 1,
        desactivada: Boolean(desactivada),
        repartida: false,
        gastado: 0,
        piden: 0,
        ops: [],
        bodega: r2(suyas.reduce((s, e) => s + e.metros, 0)),
        porLlegar: r2(enCamino.filter((d) => ids.includes(d.telaId)).reduce((s, d) => s + Number(d.metraje), 0)),
        ids,
      });
    }
    return telas.get(k);
  };
  for (const o of cortadas) {
    for (const t of o.ordenCorte.tendidos) {
      deTela(t.tela, t.color ?? '').gastado += extendidosDe(t, o.ordenCorte.trazos) + Number(t.retazo ?? 0) + Number(t.sesgo ?? 0);
    }
  }

  // ---- Insumos ----
  const insumos = new Map();
  const sumarInsumos = (o, tallas, campo) => {
    for (const i of insumosDeOrden(o.insumos, tallas.porTalla, tallas.total)) {
      const k = `${i.nombre}|${i.unidad}`;
      if (!insumos.has(k)) insumos.set(k, { insumo: i.nombre, unidad: i.unidad, gastado: 0, piden: 0, sinCantidad: [] });
      const x = insumos.get(k);
      if (i.total === null) x.sinCantidad.push(o.op);
      else x[campo] += i.total;
    }
  };
  for (const o of cortadas) {
    const t = tallasDeHoja(o.tallas, o.ordenCorte.colores);
    if (t.total) sumarInsumos(o, t, 'gastado');
  }

  // ---- Lo que piden las órdenes abiertas ----
  const sinCalculo = [];
  for (const o of abiertas) {
    const tallas = tallasDeHoja(o.tallas, o.ordenCorte?.colores ?? []);
    const ref = deReferencia(o);
    ref.abiertas.push(o.op);
    const deFicha = telasDeFicha(o.telas, existencias).filter((x) => !x.sigue);
    for (const f of deFicha) filaTela(ref, f.tela, f.color).teorico ??= numeroFicha(f.promedioTeorico);
    if (!tallas.total) {
      sinCalculo.push({ op: o.op, falta: 'cuántas prendas son' });
      continue;
    }
    sumarInsumos(o, tallas, 'piden');
    // Prendas de cada tela: las de la hoja de corte si ya las anotaron; si no, la parte que le toca.
    const nombreDe = (f) => normal(f.enInventario?.referencia ?? f.tela);
    const partes = partePorTela(deFicha.map((f) => ({ clave: claveTela(f.tela, f.color), nombre: nombreDe(f) })), ref.veces);
    const enHoja = o.ordenCorte?.colores.some((c) => c.tela) ? fichaParaImprimir(sinPrecios(o), { ...o.ordenCorte, cortadores: [] }).telas : [];
    const anotadas = deFicha.map((f) => enHoja.find((t) => claveTela(t.tela, t.color) === claveTela(f.tela, f.color))?.prendas ?? null);
    const conAnotadas = anotadas.length > 0 && anotadas.every((n) => n !== null);
    for (const [i, f] of deFicha.entries()) {
      const promedio = promedioReal(o.referencia, f.tela, f.color) ?? numeroFicha(f.promedioTeorico);
      if (!promedio) {
        sinCalculo.push({ op: o.op, falta: `el promedio de ${f.tela}` });
        continue;
      }
      const t = deTela(f.tela, f.color, f.enInventario);
      const yaSacado = sacados
        .filter((s) => s.ordenTrabajoId === o.id && t.ids.includes(s.rolloSinOc?.telaId ?? s.recepcionRollo?.detalle.ordenDetalle.telaId))
        .reduce((s, x2) => s + Number((x2.cerradoEn ? x2.metrosUsados : x2.metrosAntes) ?? 0), 0);
      const pide = Math.max(0, promedio * (conAnotadas ? anotadas[i] : tallas.total * partes[i].parte) - yaSacado);
      if (pide > 0) {
        t.piden += pide;
        t.ops.push(o.op);
        if (!conAnotadas && partes[i].supuesta) t.repartida = true;
      }
    }
  }

  const listaTelas = [...telas.values()].map(({ ids, ...t }) => {
    const compra = compras[t.id ?? ids.find((id) => compras[id])] ?? null;
    const comprar = porComprar(t);
    return { ...t, gastado: r2(t.gastado), piden: r2(t.piden), comprar, precio: compra?.precio ?? null, proveedorId: compra?.proveedorId ?? null, proveedor: compra?.proveedor ?? '', valor: compra ? Math.round(comprar * compra.precio) : null };
  }).sort((a, b) => a.tela.localeCompare(b.tela, 'es') || a.color.localeCompare(b.color, 'es'));

  return {
    periodo,
    desde: desde.toISOString(),
    cortadas: cortadas.length,
    abiertas: abiertas.length,
    telas: listaTelas,
    insumos: [...insumos.values()]
      .map((i) => ({ ...i, gastado: r2(i.gastado), piden: r2(i.piden), pedir: porComprar(i) }))
      .sort((a, b) => a.insumo.localeCompare(b.insumo, 'es')),
    referencias: [...referencias.values()]
      .map(({ veces, ...r }) => ({
        ...r,
        telas: [...r.telas.values()].map((t) => ({ tela: t.tela, teorico: t.teorico, real: t.prendas ? Math.round((t.extendidos / t.prendas) * 1000) / 1000 : null })),
      }))
      .sort((a, b) => a.referencia.localeCompare(b.referencia, 'es', { numeric: true })),
    sinCalculo,
  };
}

/** Telas por comprar, juntas por el proveedor de la última compra: [{ proveedorId, proveedor, telas, valor, enlace }] */
export function comprasPorProveedor(telas) {
  const grupos = new Map();
  for (const t of telas.filter((x) => x.comprar > 0)) {
    const k = t.proveedor || '';
    if (!grupos.has(k)) grupos.set(k, { proveedorId: t.proveedorId, proveedor: k, telas: [] });
    grupos.get(k).telas.push(t);
  }
  return [...grupos.values()]
    .map((g) => {
      const conId = g.telas.filter((t) => t.id);
      return {
        ...g,
        metros: g.telas.reduce((s, t) => s + t.comprar, 0),
        valor: g.telas.reduce((s, t) => s + (t.valor ?? 0), 0),
        enlace: conId.length ? `/ordenes/nueva?${new URLSearchParams({ ...(g.proveedorId ? { proveedor: String(g.proveedorId) } : {}), telas: conId.map((t) => `${t.id}:${t.comprar}`).join(',') })}` : null,
      };
    })
    .sort((a, b) => (a.proveedor ? 0 : 1) - (b.proveedor ? 0 : 1) || a.proveedor.localeCompare(b.proveedor, 'es'));
}
