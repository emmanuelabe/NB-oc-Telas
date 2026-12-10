// Reporte de una orden de corte para descargar en Excel o en PDF (carta vertical): los datos de la
// orden, el tiempo del corte y quiénes cortaron, las prendas por color y talla, los trazos y el
// tendido, y los rollos usados. Trae lo mismo que la hoja impresa desde la página de la orden.
import { formatoNumero, formatoFechaHora } from '@/lib/formato';
import {
  TALLAS_CORTE,
  totalColor,
  totalesPorTalla,
  metrosExtendidos,
  sobranteFaltante,
  resumenTendido,
  textoDiferencia,
  formatoDuracion,
  segundosTemporizador,
} from '@/lib/corte';
import { rollosUsados, resumenUso, trazosUsados, TEXTO_ESTADO_ROLLO } from '@/modules/ordenes-corte/reporte';
import { lineas, paraArchivo, METROS, ENTERO, NUMERO, GRIS, ROJO, VERDE, AMBAR } from './comun';
import { nuevoLibro, agregarHoja, bufferDeLibro } from './excel';
import { encabezadoPdf, tablaPdf, subtituloPdf, generarPdf, color } from './pdf';

const NOMBRE_REPORTE = 'Reporte de orden de corte';
const n = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
const m = (v) => `${formatoNumero(v)} m`;
const COLOR_ESTADO = { bodega: VERDE, agotado: GRIS, corte: AMBAR, 'sin-anotar': AMBAR };

/** Rollos de un tendido en una celda: el código en negrita y, debajo, su pedido y metros. */
function listaRollos(rollos) {
  if (!rollos.length) return '—';
  return {
    richText: rollos.flatMap((x, k) => [
      { text: `${k ? '\n' : ''}${x.codigo}`, font: { bold: true, size: 10 } },
      {
        text: `\n${x.pedido ? `OC ${x.pedido} · ${x.numero} de ${x.total}` : 'Sin OC'}${x.metros !== null ? ` · ${formatoNumero(x.metros)} m` : ''}`,
        font: { size: 9, color: { argb: GRIS } },
      },
    ]),
  };
}

/** Todo lo que lleva el reporte, con las mismas columnas en Excel y en PDF. */
function partesOrden(o, salidas) {
  const rollos = rollosUsados(o, salidas);
  const { porAnotar, cerradas, usoTotal } = resumenUso(rollos, salidas);
  const totales = totalesPorTalla(o.colores);
  const resumen = resumenTendido(o.tendidos, o.trazos);
  const trazos = trazosUsados(o);
  const diferencia = (d) => lineas(formatoNumero(d), textoDiferencia(d, formatoNumero));

  const info = {
    tiempo: `${formatoDuracion(segundosTemporizador(o.tiempoSegundos, o.cronometroDesde))}${o.cronometroDesde ? ' (corriendo)' : ''}`,
    cortadores: o.cortadores,
    lotes: o.lotesDiferentes ? `Lotes diferentes · Autorizó: ${o.autorizadoPor}` : 'Lotes iguales.',
    registrada:
      `Registrada por ${o.creadoPor ?? '—'} el ${formatoFechaHora(o.creadoEn)}` +
      (o.actualizadoEn - o.creadoEn > 1000 ? ` · última modificación ${formatoFechaHora(o.actualizadoEn)}` : ''),
    resumenTxt: [
      `Prendas: ${formatoNumero(totales.total)}`,
      `Metros de tela: ${formatoNumero(resumen.metros)}`,
      `Extendidos: ${m(resumen.extendidos)}`,
      o.tendidos.length ? textoDiferencia(resumen.diferencia, formatoNumero) : '',
    ].filter(Boolean),
    usoTxt: cerradas.length
      ? `Según lo que anotaron los operarios, se usaron ${m(usoTotal.usados)} y volvieron a bodega ${m(usoTotal.quedan)}. Ese es el dato que vale, aunque el tendido diga otra cosa.`
      : '',
    datosTxt: `Referencia ${o.referencia} · OP ${o.op} · Fecha de la orden ${o.fecha}`,
    notaTxt: `Generado el ${formatoFechaHora(new Date())}`,
  };

  const orden = {
    nombre: 'Orden',
    titulo: 'Datos de la orden',
    contenidoTxt: `Hoja 1 de 4 · Orden ${o.codigo}: datos, tiempo del corte y quiénes cortaron`,
    columnas: [
      { clave: 'dato', titulo: 'Dato', ancho: 26, valor: (f) => lineas(f.dato) },
      { clave: 'valor', titulo: 'Valor', ancho: 70 },
    ],
    filas: [
      { dato: 'ID de la orden', valor: o.codigo },
      { dato: 'Fecha de la orden', valor: o.fecha },
      { dato: 'Creada', valor: formatoFechaHora(o.creadoEn) },
      { dato: 'Referencia', valor: o.referencia },
      { dato: 'OP', valor: o.op },
      { dato: 'Telas', valor: o.telas.length ? o.telas.join(', ') : '—' },
      { dato: 'Descripción', valor: o.descripcion || '—' },
      { dato: 'Tiempo del corte', valor: info.tiempo },
      {
        dato: 'Personas que cortaron',
        valor: o.cortadores.length ? o.cortadores.map((c) => (c.cargo ? `${c.nombre} · ${c.cargo}` : c.nombre)).join('\n') : 'No se anotaron cortadores',
      },
      { dato: 'Lotes de la tela', valor: info.lotes },
      { dato: 'Prendas', valor: formatoNumero(totales.total) },
      { dato: 'Metros de tela', valor: m(resumen.metros) },
      { dato: 'Metros extendidos', valor: m(resumen.extendidos) },
      { dato: 'Sobrantes / faltantes', valor: o.tendidos.length ? textoDiferencia(resumen.diferencia, formatoNumero) : '—' },
      { dato: 'Metros usados (según los operarios)', valor: cerradas.length ? m(usoTotal.usados) : '—' },
      { dato: 'Metros que volvieron a bodega', valor: cerradas.length ? m(usoTotal.quedan) : '—' },
      { dato: 'Observaciones', valor: o.observaciones || '—' },
      { dato: 'Registro', valor: info.registrada },
    ],
    filtro: false,
  };

  const prendas = {
    nombre: 'Prendas',
    titulo: 'Prendas por color y talla',
    contenidoTxt: `Hoja 2 de 4 · Prendas por color y talla`,
    columnas: [
      { clave: 'tela', titulo: 'Tela', ancho: 13, valor: (f) => f.tela || '—' },
      { clave: 'color', titulo: 'Color', ancho: 11, valor: (f) => lineas(f.color || '—') },
      ...TALLAS_CORTE.map((t) => ({ clave: `talla-${t}`, titulo: t, ancho: t.length > 4 ? 6.5 : 5, formato: ENTERO, valor: (f) => n(f.tallas[t]) })),
      { clave: 'total', titulo: 'Total', ancho: 6.5, formato: ENTERO, valor: (f) => totalColor(f.tallas) },
      { clave: 'observacion', titulo: 'Observaciones', ancho: 15 },
    ],
    filas: o.colores,
    totales: { ...Object.fromEntries(TALLAS_CORTE.map((t) => [`talla-${t}`, totales.porTalla[t] || null])), total: totales.total },
    vacio: 'Sin colores registrados.',
  };

  const tendido = {
    nombre: 'Tendido',
    titulo: 'Trazos y tendido',
    contenidoTxt: 'Hoja 3 de 4 · Trazos y tendido: metros de cada tela, capas por trazo y lo que sobró o faltó',
    columnas: [
      { clave: 'tela', titulo: 'Tela', ancho: 11, valor: (f) => lineas(f.tela) },
      { clave: 'rollos', titulo: 'Rollos', ancho: 22, valor: (f) => listaRollos(f.rollos) },
      { clave: 'color', titulo: 'Color', ancho: 9 },
      { clave: 'metros', titulo: 'Metros', ancho: 7, formato: NUMERO, valor: (f) => n(f.metros) },
      ...trazos.map((t, k) => ({
        clave: `capas-${k}`,
        titulo: `Capas T${k + 1}${t.largo ? ` (trazo ${formatoNumero(t.largo)} m)` : ''}`,
        ancho: 8,
        formato: NUMERO,
        valor: (f) => n(f.capas[k]),
      })),
      { clave: 'retazo', titulo: 'Retazo', ancho: 6.5, formato: NUMERO, valor: (f) => n(f.retazo) },
      { clave: 'extendidos', titulo: 'Total mts extendidos', ancho: 10, formato: METROS, valor: (f) => metrosExtendidos(f.capas, o.trazos) },
      {
        clave: 'diferencia',
        titulo: 'Sobrantes / faltantes',
        ancho: 10.5,
        derecha: true,
        valor: (f) => diferencia(sobranteFaltante(f, o.trazos)),
        color: (f) => (sobranteFaltante(f, o.trazos) > 0 ? ROJO : null),
      },
    ],
    filas: o.tendidos,
    totales: o.tendidos.length
      ? { metros: resumen.metros, retazo: resumen.retazo, extendidos: resumen.extendidos, diferencia: diferencia(resumen.diferencia) }
      : null,
    vacio: 'Aún no se ha registrado el tendido.',
  };

  const usados = {
    nombre: 'Rollos usados',
    titulo: 'Rollos usados',
    contenidoTxt: 'Hoja 4 de 4 · Rollos usados: cuánto tenía cada rollo, cuánto se usó y cuánto quedó',
    columnas: [
      { clave: 'codigo', titulo: 'Rollo', ancho: 9, fijo: true, valor: (f) => lineas(f.codigo) },
      { clave: 'tela', titulo: 'Tela', ancho: 21 },
      { clave: 'origen', titulo: 'Origen', ancho: 17, fijo: true },
      { clave: 'tenia', titulo: 'Tenía (m)', ancho: 8.5, formato: METROS },
      { clave: 'usados', titulo: 'Se usó (m)', ancho: 8.5, formato: METROS, valor: (f) => f.metrosUsados ?? (f.usados === 'Todo' ? 'Todo' : null) },
      { clave: 'quedan', titulo: 'Quedó (m)', ancho: 9, formato: METROS },
      { clave: 'estado', titulo: 'Estado', ancho: 14, valor: (f) => TEXTO_ESTADO_ROLLO[f.estado], color: (f) => COLOR_ESTADO[f.estado] },
    ],
    filas: rollos,
    totales: {
      codigo: 'Total',
      tela: `${rollos.length} ${rollos.length === 1 ? 'rollo' : 'rollos'}`,
      tenia: usoTotal.tenia,
      usados: usoTotal.usados,
      quedan: usoTotal.quedan,
      estado: porAnotar ? `${porAnotar} sin anotar` : null,
    },
    vacio: 'No se usaron rollos del inventario en esta orden.',
  };

  return { info, partes: [orden, prendas, tendido, usados] };
}

/** Libro de Excel de la orden (Buffer): hojas Orden, Prendas, Tendido y Rollos usados. */
export async function excelOrdenCorte(o, salidas) {
  const { info, partes } = partesOrden(o, salidas);
  const { libro, logo } = await nuevoLibro(NOMBRE_REPORTE, `Orden de corte ${o.codigo}`);
  for (const p of partes) {
    agregarHoja(libro, { ...p, logo, nombreReporte: NOMBRE_REPORTE, datosTxt: info.datosTxt, notaTxt: info.notaTxt });
  }
  return bufferDeLibro(libro);
}

/** Dato de la orden en el PDF: la etiqueta pequeña en gris y el valor en negrita. */
const dato = (etiqueta, valor, extra = {}) => ({
  stack: [
    { text: etiqueta.toUpperCase(), fontSize: 7, color: color(GRIS) },
    { text: valor || '—', bold: true, fontSize: 9.5, margin: [0, 1, 0, 0] },
  ],
  margin: [0, 0, 6, 7],
  ...extra,
});

/** La orden en PDF (Buffer), carta vertical, en el mismo orden de la hoja impresa. */
export async function pdfOrdenCorte(o, salidas) {
  const { info, partes } = partesOrden(o, salidas);
  const [, prendas, tendido, usados] = partes;
  const caja = {
    hLineWidth: () => 0.75,
    vLineWidth: (i, nodo) => (i === 0 || i === nodo.table.widths.length ? 0.75 : 0),
    hLineColor: () => '#CFC4CA',
    vLineColor: () => '#CFC4CA',
    fillColor: () => '#FBF5F8',
    paddingLeft: () => 9,
    paddingRight: () => 9,
    paddingTop: () => 7,
    paddingBottom: () => 7,
  };
  const contenido = [
    encabezadoPdf({ nombreReporte: NOMBRE_REPORTE, contenidoTxt: `Orden ${o.codigo}`, datosTxt: info.datosTxt, notaTxt: info.notaTxt }),
    {
      table: {
        widths: ['*', '*', '*', '*'],
        body: [
          [dato('ID de la orden', o.codigo), dato('Fecha de la orden', o.fecha), dato('Creada', formatoFechaHora(o.creadoEn)), dato('Referencia', o.referencia)],
          [dato('OP', o.op), dato('Telas', o.telas.join(', '), { colSpan: 3 }), {}, {}],
          [dato('Descripción', o.descripcion, { colSpan: 4 }), {}, {}, {}],
        ],
      },
      layout: 'noBorders',
    },
    {
      table: {
        widths: [150, '*'],
        body: [
          [
            { stack: [{ text: 'TIEMPO DEL CORTE', fontSize: 7, color: color(GRIS) }, { text: info.tiempo, bold: true, fontSize: 17, margin: [0, 2, 0, 0] }] },
            {
              stack: [
                { text: 'PERSONAS QUE CORTARON', fontSize: 7, color: color(GRIS) },
                info.cortadores.length
                  ? { text: info.cortadores.flatMap((c, k) => [{ text: `${k ? '\n' : ''}${c.nombre}`, bold: true }, c.cargo ? ` · ${c.cargo}` : '']), fontSize: 9.5, margin: [0, 2, 0, 0] }
                  : { text: 'No se anotaron cortadores', bold: true, fontSize: 9.5, margin: [0, 2, 0, 0] },
              ],
            },
          ],
        ],
      },
      layout: caja,
      margin: [0, 2, 0, 8],
    },
    {
      text: [{ text: 'Nota: ', bold: true }, 'si los lotes de la tela son diferentes, pedir autorización para cortar. ', o.lotesDiferentes ? { text: info.lotes, bold: true } : info.lotes],
      fontSize: 8.5,
    },
    subtituloPdf('Prendas por color y talla'),
    tablaPdf(prendas),
    subtituloPdf('Trazos y tendido'),
    tablaPdf(tendido),
    { text: info.resumenTxt.join('      '), fontSize: 9, bold: true, margin: [0, 7, 0, 0] },
    subtituloPdf('Rollos usados'),
    usados.filas.length ? tablaPdf(usados) : { text: usados.vacio, fontSize: 9, color: color(GRIS) },
    info.usoTxt ? { text: info.usoTxt, fontSize: 8.5, margin: [0, 6, 0, 0] } : null,
    subtituloPdf('Observaciones'),
    { text: o.observaciones || '—', fontSize: 9 },
    { text: info.registrada, fontSize: 8, color: color(GRIS), margin: [0, 14, 0, 0] },
  ].filter(Boolean);
  return generarPdf({ nombreReporte: NOMBRE_REPORTE, asunto: `Orden de corte ${o.codigo}`, pie: `Orden ${o.codigo}`, contenido });
}

/** Nombre del archivo, ej. "orden-de-corte-REF-OP.pdf". */
export const nombreArchivoOrden = (o, extension) => `orden-de-corte-${paraArchivo(o.codigo)}.${extension}`;
