// Ficha técnica / orden de trabajo lista para imprimir: lo que escribió Diseño más lo que llenó Corte
// en la hoja de corte (unidades cortadas por talla, capas, metros extendidos, retazos y faltantes de
// cada tela, y el promedio real por prenda). La usan la página para imprimir, el PDF y el Excel.
import { TALLAS_CORTE, totalColor, resumenTendido } from './corte';
import { tallasDeHoja, prendasDeTela } from './tallas';
import { emparejarTela } from './telas-ficha';
import { formatoMoneda } from './formato';
import { claveTalla } from './cambios-ficha';

/** Tallas de la ficha cuando Diseño no escribió ninguna. */
export const TALLAS_FICHA = ['MINI', 'XXS', 'XS', 'S', 'M', 'L'];
const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const r2 = (n) => Math.round(n * 100) / 100;
const normal = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toUpperCase();
const decimal = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });
const decimal3 = new Intl.NumberFormat('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 3 });

/** Número para la ficha: "12,5"; vacío si no hay. */
export const numeroFicha = (n) => (n === null || n === undefined || n === '' ? '' : decimal.format(n));

/** Faltante (positivo) o sobrante (negativo) en texto corto: "Faltan 2 m" / "Sobran 1,5 m" / "Exacto". */
export function textoFaltante(dif) {
  if (dif === null || dif === undefined) return '';
  if (dif > 0) return `Faltan ${decimal.format(dif)} m`;
  if (dif < 0) return `Sobran ${decimal.format(-dif)} m`;
  return 'Exacto';
}

/** Tallas que siempre salen en la ficha impresa, como en el Excel de Diseño (de la MINI a la XL). */
export const TALLAS_IMPRESION = ['MINI', 'XXS', 'XS', 'S', 'M', 'L', 'XL'];

/**
 * Tallas de la ficha impresa: siempre de la MINI a la XL, más las que escribió Diseño o se cortaron y
 * no están en esa lista (ej. XXXS), en el orden de las tallas de corte.
 */
function tallasDe(orden, porTalla) {
  const deFicha = orden.tallas.map((t) => String(t.talla ?? '').trim().toUpperCase()).filter(Boolean);
  const cortadas = TALLAS_CORTE.filter((t) => num(porTalla?.[t]) > 0);
  const extra = [...deFicha, ...cortadas].filter((t) => !TALLAS_IMPRESION.includes(t));
  if (!extra.length) return [...TALLAS_IMPRESION];
  const orden_ = (t) => {
    const i = TALLAS_CORTE.indexOf(t);
    return i < 0 ? TALLAS_CORTE.length : i;
  };
  return [...new Set([...TALLAS_IMPRESION, ...extra])].sort((a, b) => orden_(a) - orden_(b));
}

/**
 * Lo que necesita el editor de tallas: las columnas de la ficha con su proporción, y qué insumos llevan
 * medida por talla (para avisar si a una talla nueva le falta).
 */
export function datosEditorTallas(orden) {
  const fila = (t) => orden.tallas.find((x) => claveTalla(x.talla) === t);
  return {
    tallas: tallasDe(orden).map((t) => ({ talla: t, proporcion: String(fila(t)?.proporcion ?? '').trim() })),
    insumos: orden.insumos
      .map((i) => ({ insumo: i.insumo ?? '', conMedida: Object.entries(i.medidas ?? {}).filter(([, v]) => v).map(([t]) => claveTalla(t)) }))
      .filter((i) => i.conMedida.length),
    deExcel: Boolean(orden.archivo),
  };
}

/**
 * Precio y fecha de entrada de una tela sacados de los rollos que se usaron en la hoja de corte (su
 * pedido y su verificación). Si los rollos vienen de pedidos con precios o fechas distintas, salen
 * todos separados por " / ". entradas: [{ precio, fecha: 'AAAA-MM-DD' }].
 */
function deRollos(entradas) {
  const distintos = (lista) => [...new Set(lista.filter((v) => v !== null && v !== undefined && v !== ''))];
  const precios = distintos(entradas.map((e) => e.precio)).sort((a, b) => a - b);
  const fechas = distintos(entradas.map((e) => e.fecha)).sort();
  return {
    precio: precios.map((p) => formatoMoneda(p)).join(' / '),
    fechaEntrada: fechas.map((f) => f.split('-').reverse().join('/')).join(' / '),
  };
}

/**
 * Filas de telas: cada tela de la ficha con lo que se tendió de ella en la hoja de corte (por nombre; si
 * la ficha trae la misma tela en varios colores, también por color). Las telas que se tendieron y no
 * estaban en la ficha salen al final. cortado: tallasDeHoja de la hoja.
 */
function filasTelas(orden, hoja, entradas = null, cortado = null) {
  const tendidos = hoja?.tendidos ?? [];
  const trazos = hoja?.trazos ?? [];
  const usados = new Set();
  const repetidas = (nombre) => orden.telas.filter((t) => normal(t.tela) === nombre).length > 1;

  // enHoja: nombre con el que esa tela está en la hoja de corte.
  const calcular = (ficha, lista, enHoja, colorTela) => {
    const capas = lista.reduce((s, t) => s + (t.capas ?? []).reduce((a, c) => a + num(c), 0), 0);
    // Sesgos: opcionales en la hoja de corte.
    const { metros, extendidos, retazo: retazos, sesgo: sesgos, diferencia } = resumenTendido(lista, trazos);
    // Prendas cortadas de esta tela (si la hoja dice de qué tela es cada color); si no, todas.
    const conTela = (hoja?.colores ?? []).some((c) => c.tela);
    const colores = (hoja?.colores ?? []).filter(
      (c) => !conTela || (normal(c.tela) === enHoja && (!colorTela || !c.color || normal(c.color) === normal(colorTela))),
    );
    // Si no anotaron prendas de esta tela, valen las de toda la orden (salvo que sea uno de varios colores).
    const variosColores = tendidos.some((t) => normal(t.tela) === normal(lista[0]?.tela) && !lista.includes(t));
    const unidades = cortado ? prendasDeTela(cortado, colores.reduce((s, c) => s + totalColor(c.tallas), 0), variosColores) : 0;
    const hayTendido = lista.length > 0;
    // Precio y fecha de entrada: los que escribió el administrador; si no, los del pedido de sus rollos.
    const pedido = entradas ? deRollos(lista.flatMap((t) => entradas[tendidos.indexOf(t)] ?? [])) : { precio: '', fechaEntrada: '' };
    return {
      tela: ficha?.tela || lista[0]?.tela || '',
      color: ficha?.color || colorTela || '',
      ancho: ficha?.ancho ?? '',
      // Largo del trazo: el de la ficha; si no lo trae, los trazos de la hoja.
      largoTrazo: ficha?.largoTrazo || (hayTendido ? trazos.filter((t) => num(t.largo) > 0).map((t) => `${numeroFicha(t.largo)} m`).join(' / ') : ''),
      promedioTeorico: ficha?.promedioTeorico ?? '',
      promedioReal: hayTendido && unidades > 0 && extendidos > 0 ? decimal3.format(extendidos / unidades) : ficha?.promedioReal ?? '',
      prendas: hayTendido && unidades > 0 ? unidades : null, // en cuántas prendas va esta tela
      capas: hayTendido ? capas : null,
      extendidos: hayTendido ? extendidos : null,
      sesgos: hayTendido && sesgos > 0 ? sesgos : null,
      retazos: hayTendido ? retazos : null,
      faltante: lista.some((t) => (t.metros !== null && t.metros !== '') || (t.diferenciaReal ?? null) !== null) ? diferencia : null,
      metros: hayTendido ? metros : null,
      precio: ficha?.precio || pedido.precio,
      fechaEntrada: ficha?.fechaEntrada || pedido.fechaEntrada,
      factura: ficha?.factura ?? '',
    };
  };

  // Si en la hoja no está con ese mismo nombre, la que se le parece ("GHANDAY NEGRO" es GHANDAY · Negro).
  const enLaHoja = new Set(tendidos.map((t) => normal(t.tela)));
  const catalogoHoja = tendidos.map((t) => ({ referencia: t.tela, color: t.color ?? '' }));
  const deFicha = orden.telas.map((f) => {
    if (enLaHoja.has(normal(f.tela))) return { nombre: normal(f.tela), color: repetidas(normal(f.tela)) ? f.color : '' };
    const tela = emparejarTela(f.tela, f.color, catalogoHoja);
    if (!tela) return { nombre: normal(f.tela), color: '' };
    // Con el color en el nombre, puede haber una fila por color: cada una toma el suyo.
    const varias = orden.telas.filter((x) => emparejarTela(x.tela, x.color, catalogoHoja)?.referencia === tela.referencia).length > 1;
    return { nombre: normal(tela.referencia), color: varias ? tela.color : '' };
  });
  const filas = orden.telas.map((f, k) => {
    const { nombre, color } = deFicha[k];
    const lista = tendidos.filter((t, i) => !usados.has(i) && normal(t.tela) === nombre && (!color || normal(t.color) === normal(color)));
    lista.forEach((t) => usados.add(tendidos.indexOf(t)));
    return calcular(f, lista, nombre, color);
  });
  // Telas tendidas que no estaban en la ficha.
  const sobrantes = tendidos.filter((_, i) => !usados.has(i));
  for (const nombre of [...new Set(sobrantes.map((t) => normal(t.tela)))]) {
    filas.push(calcular(null, sobrantes.filter((t) => normal(t.tela) === nombre), nombre, ''));
  }
  return filas;
}

/**
 * Todo lo de la ficha para imprimir. orden: la orden de trabajo; hoja: su hoja de corte (o null);
 * tiempos: tiemposDeOrdenTrabajo (o null); entradas: entradasDeHoja de la hoja (solo para el
 * administrador, que es quien ve los precios; null = no se completan).
 */
export function fichaParaImprimir(orden, hoja = null, tiempos = null, entradas = null) {
  const cortado = hoja ? tallasDeHoja(orden.tallas, hoja.colores) : null;
  const tallas = tallasDe(orden, cortado?.porTalla);
  const deTalla = (t) => orden.tallas.find((x) => String(x.talla ?? '').trim().toUpperCase() === t) ?? {};
  const filaTallas = {
    proporcion: tallas.map((t) => deTalla(t).proporcion ?? ''),
    // Con la hoja hecha y sin proporción real escrita, salió la proporción de la ficha.
    real: tallas.map((t) => deTalla(t).real || (cortado ? deTalla(t).proporcion : '') || ''),
    unidades: tallas.map((t) => (cortado && cortado.total !== null ? num(cortado.porTalla[t]) : null)),
  };
  // Columnas de talla de los insumos: las mismas de la ficha.
  const insumos = orden.insumos.map((i) => ({
    insumo: i.insumo ?? '',
    medida: i.medida ?? '',
    cantidad: i.cantidad ?? '',
    porTalla: tallas.map((t) => i.medidas?.[t] ?? ''),
    // Fichas viejas: las medidas por talla venían en un solo texto.
    notaTallas: i.porTalla ?? '',
  }));
  const telas = filasTelas(orden, hoja, entradas, cortado);
  return {
    op: orden.op,
    referencia: orden.referencia,
    fecha: orden.fecha,
    plu: orden.plu,
    molde: orden.molde,
    descripcion: orden.descripcion,
    lavado: orden.lavado,
    hilos: orden.hilos,
    procesos: orden.procesos,
    marquilla: orden.marquilla,
    especificaciones: orden.especificaciones,
    estado: orden.estado,
    tallas,
    filaTallas,
    totalUnidades: cortado ? cortado.total : null,
    insumos,
    telas,
    // Tabla de precios: la del Excel de Diseño tal cual; si no hay, la de cada tela (escrita en la página o del pedido).
    precios: Array.isArray(orden.precios) && orden.precios.length
      ? orden.precios.map((p) => ({ tela: p.tela ?? '', color: p.nota ?? '', precio: p.precio ?? '', fechaEntrada: p.fechaEntrada ?? '', factura: p.factura ?? '' }))
      : telas.some((t) => t.precio || t.fechaEntrada || t.factura) ? telas : [],
    imagenes: orden.imagenes ?? [],
    hoja: hoja ? { id: hoja.id, codigo: hoja.codigo, personas: hoja.cortadores.map((c) => c.nombre) } : null,
    tiempos,
  };
}
