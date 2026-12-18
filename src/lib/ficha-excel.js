// Lector de la ficha técnica / orden de trabajo que Diseño hace en Excel (archivos "OP(REFERENCIA).xls"
// de la carpeta FICHAS de Trazos3). El formato es el mismo desde 2015, pero las filas se corren de una
// OP a otra (según cuántos insumos tenga), así que todo se busca por sus etiquetas ("REFERENCIA",
// "INSUMOS", "TALLAS", "TELA"…) y nunca por filas fijas.
//
// leerFichaExcel(buffer, nombreArchivo) → { ok: true, datos, advertencias } | { ok: false, error }
// `datos` tiene la misma forma que guarda la página al escribir una orden de trabajo a mano.
import XLSX from 'xlsx';

/** Nombre de archivo de una OP: "11978(60891).xls" → { op: '11978', referencia: '60891' }. */
export function opDelNombre(nombre) {
  const t = String(nombre ?? '');
  const m = t.match(/^\s*(\d{3,})\s*\(([^)]*)\)\s*\.xlsx?$/i);
  if (m) return { op: m[1], referencia: m[2].trim() };
  // Nombres mal escritos por Diseño: "10052-1(19357).xls", "10107(50841)xls", "6755(8213.xls".
  // La OP y la referencia de verdad salen de las celdas; esto solo dice que el archivo es una OP.
  const r = t.match(/^\s*(\d{3,})(?:\s*-\s*\d+)?\s*\(\s*([^)]*?)\s*\)?\s*(?:\.?xlsx?)*$/i);
  return r ? { op: r[1], referencia: r[2].trim(), malEscrito: true } : null;
}

const normal = (t) =>
  String(t ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
const corta = (t, max) => {
  const s = String(t ?? '').replace(/\s+\n/g, '\n').trim();
  return s.length > max ? s.slice(0, max) : s;
};
// Nombres de talla que van de encabezado en las tablas (no son datos).
const TALLAS_SUELTAS = /^(MINI|MIN|XXS|XS|S|M|L|XL|XXL|\d{1,2}|[A-Z]{1,3}\s*-\s*[A-Z]{1,3}|\d{1,2}\s*-\s*\d{1,2})$/;
// Etiquetas fijas de la plantilla de la OP (no son datos).
const ETIQUETAS = new Set(
  [
    'N', 'N°', 'NO', 'NO.', 'N.', 'FECHA', 'REFERENCIA', 'MOLDE', 'PLU', 'DESCRIPCION DE DISENO', 'DESCRIPCION', 'LAVADO', 'HILOS',
    'INSUMOS', 'INSUMO', 'MEDIDA', 'MEDIDAS', 'CANT. / PRENDA', 'CANT./PRENDA', 'CANT / PRENDA', 'CANTIDAD', 'PROCESOS', 'MARQUILLA',
    'ESPECIFICACIONES', 'MUESTRA TELAS', 'MUESTRA TELA', 'TALLAS', 'TALLA', 'PROPORCION', 'PROPORCION REAL', 'REAL',
    'UNIDADES CORTADAS', 'TOTAL UNIDADES CORTADAS', 'TOTAL', 'TOTALES', 'TELA', 'TELAS', 'ANCHO TELA', 'ANCHO', 'LARGO TRAZO', 'LARGO',
    'PROMEDIOS', 'PROMEDIO', 'TEORICO', 'CAPAS', 'MTS EXTENDIDO', 'MTS EXTENDIDOS', 'SESGOS', 'SESGO', 'RETAZOS', 'RETAZO', 'FALTANTE',
    'PRECIO ($)', 'PRECIO', 'FECHA ENTRADA', 'FECHA DE ENTRADA', 'NO. FACTURA', 'N° FACTURA', 'FACTURA', 'FICHA TECNICA', 'ORDEN DE PRODUCCION', 'FICHA TECNICA / ORDEN DE TRABAJO', 'FICHA TECNICA/ORDEN DE TRABAJO',
    'ORDEN DE TRABAJO', 'INSTRUCCION DE LAVADO', 'FRENTE', 'ESPALDA', 'MUESTRA', 'MUESTRAS', 'MUESTRAS / TELAS / FRENTE', 'MUESTRAS TELAS',
    'MUESTRA DE TELAS', 'MUESTRAS DE TELA', 'DIBUJO', 'DISENO',
  ].map((x) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()),
);
const dosDig = (n) => String(n).padStart(2, '0');

/** Fecha de la celda: fecha de Excel, número de serie o texto "dd/mm/aaaa" → "AAAA-MM-DD" (o null). */
function fechaDe(v) {
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    // SheetJS arma la fecha en hora local del PC; se toma el día que muestra Excel.
    return `${v.getFullYear()}-${dosDig(v.getMonth() + 1)}-${dosDig(v.getDate())}`;
  }
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    // Número de serie de Excel (días desde el 30/12/1899).
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86_400_000);
    return `${d.getUTCFullYear()}-${dosDig(d.getUTCMonth() + 1)}-${dosDig(d.getUTCDate())}`;
  }
  const m = String(v ?? '').trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) {
    let [, d, mes, a] = m.map(Number);
    if (a < 100) a += 2000;
    if (mes >= 1 && mes <= 12 && d >= 1 && d <= 31) return `${a}-${dosDig(mes)}-${dosDig(d)}`;
  }
  const iso = String(v ?? '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  return iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : null;
}

/** Texto de una celda (números sin ".0" de más). */
function textoDe(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return fechaDe(v) ?? '';
  if (typeof v === 'number') return String(Math.round(v * 1000) / 1000);
  return String(v).trim();
}

/** La hoja de la OP: la primera que tenga "REFERENCIA" e "INSUMOS" (normalmente Hoja1). */
function hojaDeLaOp(libro) {
  for (const nombre of libro.SheetNames) {
    const hoja = libro.Sheets[nombre];
    if (!hoja?.['!ref']) continue;
    const t = XLSX.utils.sheet_to_json(hoja, { header: 1, raw: true, defval: null, blankrows: true });
    const todo = t.flat().map(normal);
    // La Hoja2 es la plantilla en blanco ("LLENA DISEÑO"): tiene las etiquetas pero no la OP.
    if (todo.includes('REFERENCIA') && todo.includes('INSUMOS') && !todo.some((x) => x.startsWith('LLENA DISENO'))) return { filas: t, nombre };
  }
  return null;
}

/**
 * Lee el libro de Excel de una OP. nombreArchivo sirve para revisar que la OP y la referencia de las
 * celdas coincidan con las del nombre (si no, se avisa y mandan las celdas).
 */
export function leerFichaExcel(buffer, nombreArchivo = '') {
  let libro;
  try {
    libro = XLSX.read(buffer, { type: 'buffer', cellDates: true, cellFormula: false, cellHTML: false, cellStyles: false });
  } catch (e) {
    return { ok: false, error: `No se pudo abrir el Excel: ${e?.message || e}` };
  }
  const laHoja = hojaDeLaOp(libro);
  if (!laHoja) return { ok: false, error: 'No parece una ficha técnica: no tiene REFERENCIA e INSUMOS' };
  const filas = laHoja.filas;

  const advertencias = [];
  const celda = (f, c) => filas[f]?.[c] ?? null;
  const txt = (f, c) => textoDe(celda(f, c));
  const etiqueta = (f, c) => normal(celda(f, c));
  const ancho = Math.max(0, ...filas.map((f) => f.length));

  /** Primera celda cuya etiqueta cumpla `prueba`, entre las filas [desde, hasta). */
  const buscar = (prueba, desde = 0, hasta = filas.length) => {
    for (let f = desde; f < Math.min(hasta, filas.length); f++) {
      for (let c = 0; c < (filas[f]?.length ?? 0); c++) if (prueba(etiqueta(f, c))) return { f, c };
    }
    return null;
  };
  const es = (t) => (x) => x === t;
  /** Valor a la derecha de una etiqueta (la siguiente celda con algo, en la misma fila). */
  const derecha = (pos, crudo = false) => {
    if (!pos) return crudo ? null : '';
    for (let c = pos.c + 1; c < ancho; c++) {
      const v = celda(pos.f, c);
      if (v !== null && textoDe(v) !== '') return crudo ? v : textoDe(v);
    }
    return crudo ? null : '';
  };
  /** Texto debajo de una etiqueta (las filas siguientes en esa columna, hasta la próxima etiqueta). */
  const debajo = (pos, alto = 8, paraEn = () => false) => {
    if (!pos) return '';
    const partes = [];
    for (let f = pos.f + 1; f < Math.min(filas.length, pos.f + 1 + alto); f++) {
      if (paraEn(f)) break;
      const t = txt(f, pos.c);
      if (t && !ETIQUETAS.has(normal(t))) partes.push(t);
    }
    return partes.join('\n');
  };

  // ── Encabezado ──
  const cab = 12; // el encabezado va en las primeras filas
  const posN = buscar((x) => x === 'N' || x === 'N°' || x === 'NO' || x === 'NO.' || x === 'N.', 0, cab);
  const posRef = buscar(es('REFERENCIA'), 0, cab);
  const posFecha = buscar(es('FECHA'), 0, cab);
  const delNombre = opDelNombre(nombreArchivo);
  if (delNombre?.malEscrito) advertencias.push(`El nombre del archivo está mal escrito (${corta(nombreArchivo, 80)}); debería ser OP(REFERENCIA).xls`);

  let op = derecha(posN).replace(/\.0+$/, '');
  if (!op && delNombre) {
    op = delNombre.op;
    advertencias.push('La OP no está escrita en la ficha: se tomó del nombre del archivo');
  }
  let referencia = derecha(posRef).replace(/\.0+$/, '');
  if (!referencia && delNombre) {
    referencia = delNombre.referencia;
    advertencias.push('La referencia no está escrita en la ficha: se tomó del nombre del archivo');
  }
  if (!op || !referencia) return { ok: false, error: 'La ficha no tiene OP o referencia' };
  if (delNombre && delNombre.op !== op) advertencias.push(`La ficha dice OP ${op} pero el archivo se llama ${nombreArchivo}`);
  if (delNombre && normal(delNombre.referencia) !== normal(referencia)) {
    advertencias.push(`La ficha dice referencia ${referencia} pero el archivo se llama ${nombreArchivo}`);
  }

  const fechaCruda = derecha(posFecha, true);
  const fecha = fechaDe(fechaCruda);
  if (fechaCruda !== null && !fecha) advertencias.push(`Fecha de la ficha no entendida: "${textoDe(fechaCruda)}"`);
  if (fecha) {
    const anio = Number(fecha.slice(0, 4));
    const numOp = Number(op);
    // Las OP van seguidas: desde la ~11.600 son de 2026. Una fecha de otro año suele ser un error de digitación.
    if (anio < 2010 || anio > new Date().getFullYear() + 1) advertencias.push(`Fecha sospechosa en la ficha: ${fecha}`);
    else if (numOp >= 11600 && anio < 2026) advertencias.push(`Revisa la fecha: la ficha dice ${fecha.split('-').reverse().join('/')}`);
  }

  const molde = derecha(buscar(es('MOLDE'), 0, cab));
  const plu = derecha(buscar(es('PLU'), 0, cab));

  // ── Textos ──
  const posDesc = buscar((x) => x.startsWith('DESCRIPCION DE DISENO') || x === 'DESCRIPCION');
  const posLavado = buscar((x) => x.startsWith('INSTRUCCION DE LAVADO'));
  const posHilos = buscar(es('HILOS'));
  const posInsumos = buscar(es('INSUMOS'));
  const posProcesos = buscar(es('PROCESOS'));
  const posMarquilla = buscar(es('MARQUILLA'));
  const posEspec = buscar(es('ESPECIFICACIONES'));
  const posMuestra = buscar((x) => x.startsWith('MUESTRA TELA'));
  const posTallas = buscar(es('TALLAS'));

  // ── Insumos: de la fila siguiente a "INSUMOS" hasta antes de "PROCESOS" ──
  const insumos = [];
  if (posInsumos) {
    const fh = posInsumos.f;
    let cMedida = null;
    let cCant = null;
    const tallasInsumo = []; // [{ c, talla }]
    for (let c = posInsumos.c + 1; c < ancho; c++) {
      const e = etiqueta(fh, c);
      if (!e) continue;
      if (cMedida === null && e.startsWith('MEDIDA')) cMedida = c;
      else if (cCant === null && e.startsWith('CANT')) cCant = c;
      else tallasInsumo.push({ c, talla: e });
    }
    const fin = posProcesos ? posProcesos.f : Math.min(filas.length, fh + 40);
    for (let f = fh + 1; f < fin; f++) {
      const nombre = txt(f, posInsumos.c);
      const medida = cMedida !== null ? txt(f, cMedida) : '';
      const cantidad = cCant !== null ? txt(f, cCant) : '';
      const medidas = {};
      for (const { c, talla } of tallasInsumo) {
        const v = txt(f, c);
        if (v) medidas[talla.slice(0, 20)] = corta(v, 30);
      }
      if (!nombre && !medida && !cantidad && !Object.keys(medidas).length) continue;
      const previo = insumos[insumos.length - 1];
      if (!nombre && previo) {
        // Fila sin nombre debajo de un insumo: son más medidas de ese insumo (ej. "PRETINA" del cierre).
        const rotulo = cantidad || medida;
        if (!rotulo && !Object.keys(previo.medidas).length) {
          previo.medidas = medidas;
          continue;
        }
        insumos.push({ insumo: corta(rotulo ? `${previo.insumo} · ${rotulo}` : previo.insumo, 120), medida: rotulo ? '' : corta(medida, 80), cantidad: rotulo ? '' : corta(cantidad, 80), medidas });
        continue;
      }
      insumos.push({ insumo: corta(nombre || cantidad || medida, 120), medida: nombre ? corta(medida, 80) : '', cantidad: nombre ? corta(cantidad, 80) : '', medidas });
    }
  }

  // ── Tallas: la fila "TALLAS" da los nombres; las de "PROPORCION…" la proporción (puede haber una por color) ──
  const tallas = [];
  const notasProporcion = []; // color y notas de la proporción, tal cual el Excel
  if (posTallas) {
    const cols = [];
    for (let c = posTallas.c + 1; c < ancho; c++) {
      const e = etiqueta(posTallas.f, c);
      if (e && e !== 'TOTAL' && e !== 'TOTALES') cols.push({ c, talla: e.slice(0, 20) });
    }
    const proporciones = []; // [{ color, valores: { c: '40' } }]
    const realPorCol = {};
    for (let f = posTallas.f + 1; f < Math.min(filas.length, posTallas.f + 12); f++) {
      const e = etiqueta(f, posTallas.c);
      if (e === 'TELA' || e.startsWith('UNIDADES')) break;
      // "PROPORCION REAL" / "REAL": la suele llenar Corte, pero si el Excel ya la trae se guarda por talla.
      if (e === 'REAL' || e === 'PROPORCION REAL') {
        for (const { c } of cols) if (txt(f, c)) realPorCol[c] = corta(txt(f, c), 20);
        continue;
      }
      if (!e.startsWith('PROPORCION')) continue;
      let color = e.replace(/^PROPORCION(ES)?/, '').trim();
      const valores = {};
      for (const { c } of cols) valores[c] = txt(f, c);
      // En otras celdas de la fila (fuera de las tallas) puede ir el color o una nota.
      const enCols = new Set(cols.map((x) => x.c));
      for (let c = posTallas.c + 1; c < ancho; c++) {
        const v = txt(f, c);
        if (enCols.has(c) || !v || /^[\d.,\s]+$/.test(v)) continue;
        // "TODA LA TELA 781 MTS", "MITAD DE LA TELA": es una nota de cuánta tela va, no un color.
        if (/\bTELA\b|\bMTS?\b|\bMETROS?\b/.test(normal(v))) notasProporcion.push(v);
        else if (color) {
          // El mismo color repetido a la derecha no se repite; otro texto lo distingue ("ROSADOS" + "CORTOS").
          if (normal(v) !== color && !color.includes(normal(v))) color = `${color} ${normal(v)}`;
        }
        else color = normal(v);
      }
      // El TOTAL de la fila: se revisa contra la suma (el total se calcula, no se guarda aparte).
      const cTotal = (() => { for (let c = posTallas.c + 1; c < ancho; c++) if (['TOTAL', 'TOTALES'].includes(etiqueta(posTallas.f, c))) return c; return null; })();
      if (cTotal !== null && typeof celda(f, cTotal) === 'number') {
        const suma = Object.values(valores).reduce((a, v) => a + (Number(String(v).replace(',', '.')) || 0), 0);
        if (Math.abs(suma - celda(f, cTotal)) > 0.001) {
          advertencias.push(`El TOTAL de la proporción en el Excel (${txt(f, cTotal)}) no da igual a la suma de las tallas (${suma})`);
          notasProporcion.push(`${txt(f, posTallas.c) || 'PROPORCION'} TOTAL ${txt(f, cTotal)}`);
        }
      }
      if (!Object.values(valores).some(Boolean)) {
        if (color) notasProporcion.push(color);
        continue;
      }
      proporciones.push({ color, valores, etiqueta: txt(f, posTallas.c) });
      // Debajo de la proporción a veces va el color solo ("BEIGE"), en una fila sin etiqueta.
      const sig = (filas[f + 1] ?? []).map(textoDe).filter(Boolean);
      if (!etiqueta(f + 1, posTallas.c) && sig.length === 1 && !/^[\d.,\s]+$/.test(sig[0])) notasProporcion.push(sig[0]);
    }
    // El rótulo "PROPORCION BEIGE" se guarda tal cual en las notas de la proporción.
    notasProporcion.unshift(...proporciones.filter((p) => p.color).map((p) => (normal(p.etiqueta) !== 'PROPORCION' ? p.etiqueta : p.color)));
    if (proporciones.length > 1) {
      advertencias.push(`La proporción viene por color (${proporciones.map((p) => p.color || 'sin color').join(', ')}): cada talla dice el color de cada valor`);
    } else if (proporciones[0]?.color) {
      advertencias.push(`La proporción de tallas es del color ${proporciones[0].color}`);
    }
    // Con varias filas de proporción (una por color), cada valor lleva su color: "BEIGE 40 / NEGRO 20".
    const varias = proporciones.length > 1;
    for (const { c, talla } of cols) {
      const valores = proporciones
        .filter((p) => p.valores[c] !== '')
        .map((p) => (varias && p.color ? `${p.color} ${p.valores[c]}` : p.valores[c]));
      tallas.push(realPorCol[c] ? { talla, proporcion: corta(valores.join(' / '), 60), real: realPorCol[c] } : { talla, proporcion: corta(valores.join(' / '), 60) });
    }
  }

  // ── Telas: filas debajo del encabezado "TELA" / "ANCHO TELA" hasta la tabla de precios o el final ──
  const telas = [];
  const preciosExcel = []; // tabla de precios, tal cual
  const posTela = buscar((x) => x === 'TELA', posTallas ? posTallas.f : 0);
  if (posTela) {
    const fh = posTela.f;
    const cTela = posTela.c;
    const columna = (prueba) => {
      for (let c = cTela + 1; c < ancho; c++) if (prueba(etiqueta(fh, c))) return c;
      return null;
    };
    const cAncho = columna((x) => x.startsWith('ANCHO'));
    const cLargo = columna((x) => x.startsWith('LARGO'));
    const cProm = columna((x) => x.startsWith('PROMEDIO'));
    // Debajo de PROMEDIOS van TEORICO y REAL (el real lo llena Corte, pero si Diseño lo trae se guarda).
    const cReal = cProm !== null && normal(celda(fh + 1, cProm + 1)) === 'REAL' ? cProm + 1 : null;
    let vacias = 0;
    for (let f = fh + 1; f < Math.min(filas.length, fh + 25); f++) {
      // La fila "TEORICO / REAL" es parte del encabezado.
      if ((cProm !== null && etiqueta(f, cProm) === 'TEORICO') || etiqueta(f, cTela) === 'TEORICO') continue;
      // La tabla de precios ("TELA · PRECIO ($) · FECHA ENTRADA") va aparte: ahí termina la de telas.
      const filaTxt = (filas[f] ?? []).map(normal);
      if (filaTxt.includes('TELA') || filaTxt.some((x) => x.startsWith('PRECIO'))) break;
      const nombre = txt(f, cTela);
      if (!nombre) {
        if (++vacias >= 2) break;
        continue;
      }
      vacias = 0;
      telas.push({
        tela: corta(nombre, 120),
        color: '',
        ancho: cAncho !== null ? corta(txt(f, cAncho), 20) : '',
        largoTrazo: cLargo !== null ? corta(txt(f, cLargo), 20) : '',
        promedioTeorico: cProm !== null ? corta(txt(f, cProm), 20) : '',
        promedioReal: cReal !== null ? corta(txt(f, cReal), 20) : '',
      });
    }
  }

  // ── Precios: tabla "TELA · PRECIO ($) · FECHA ENTRADA · No. FACTURA" al final (la llena Diseño) ──
  const posPrecio = buscar((x) => x.startsWith('PRECIO'), posTela ? posTela.f : 0);
  if (posPrecio) {
    const fh = posPrecio.f;
    const colDe = (prueba) => {
      for (let c = 0; c < ancho; c++) if (prueba(etiqueta(fh, c))) return c;
      return null;
    };
    const cNom = colDe((x) => x === 'TELA') ?? Math.max(0, posPrecio.c - 1);
    const cPrecio = posPrecio.c;
    const cFecha = colDe((x) => x.startsWith('FECHA'));
    const cFactura = colDe((x) => x.includes('FACTURA'));
    const precios = [];
    let vacias = 0;
    for (let f = fh + 1; f < Math.min(filas.length, fh + 25); f++) {
      const nombre = txt(f, cNom);
      // Tal cual está en el Excel (sin darle formato de pesos).
      const precio = txt(f, cPrecio);
      const fechaCruda = cFecha !== null ? celda(f, cFecha) : null;
      const iso = fechaCruda !== null ? fechaDe(fechaCruda) : null;
      const fechaEntrada = iso ? iso.split('-').reverse().join('/') : cFecha !== null ? txt(f, cFecha) : '';
      const factura = cFactura !== null ? txt(f, cFactura) : '';
      if (!nombre && !precio && !fechaEntrada && !factura) {
        if (++vacias >= 2) break;
        continue;
      }
      vacias = 0;
      // Una fila con solo el nombre debajo de una tela es su color o una nota ("10 LT GRAY", "LAVANDERIA").
      if (nombre && !precio && !fechaEntrada && !factura && precios.length) {
        const prev = precios[precios.length - 1];
        prev.nota = prev.nota ? `${prev.nota} · ${nombre}` : nombre;
        continue;
      }
      precios.push({ tela: nombre, precio: corta(precio, 30), fechaEntrada: corta(fechaEntrada, 30), factura: corta(factura, 40), nota: '' });
    }
    // La tabla de precios se guarda aparte y tal cual (los nombres no siempre coinciden con los de la
    // tabla de telas: "IND.AMERICAN" / "INDIGO AMERICAN", o Diseño cambió la tela). Solo se avisa.
    const clave = (x) => normal(x).replace(/[^A-Z0-9]/g, '');
    for (const p of precios) {
      const k = clave(p.tela);
      const hay = telas.some((t) => { const kt = clave(t.tela); return kt && k && (kt === k || kt.startsWith(k) || k.startsWith(kt)); });
      if (p.tela && !hay) advertencias.push(`La tela "${corta(p.tela, 60)}" de la tabla de precios no tiene el mismo nombre en la tabla de telas`);
    }
    preciosExcel.push(...precios);
  }

  const finEspec = (f) => (posMuestra && f >= posMuestra.f) || (posTallas && f >= posTallas.f);
  const datos = {
    op: corta(op, 40),
    referencia: corta(referencia, 60),
    fecha,
    molde: corta(molde, 60) || null,
    plu: corta(plu, 60) || null,
    descripcion: corta(derecha(posDesc) || debajo(posDesc, 1), 1000) || null,
    lavado: corta(derecha(posLavado) || debajo(posLavado, 1), 500) || null,
    hilos: corta(derecha(posHilos) || debajo(posHilos, 1), 500) || null,
    procesos: corta(debajo(posProcesos, 3, (f) => posEspec && f >= posEspec.f), 500) || null,
    marquilla: corta(debajo(posMarquilla, 3, (f) => posEspec && f >= posEspec.f), 300) || null,
    especificaciones: corta([debajo(posEspec, 30, finEspec), notasProporcion.length ? `Proporción: ${[...new Set(notasProporcion)].join(' · ')}` : ''].filter(Boolean).join('\n'), 5000) || null,
    insumos: insumos.slice(0, 40),
    tallas: tallas.slice(0, 20),
    telas: telas.slice(0, 20),
    precios: preciosExcel.slice(0, 20),
    imagenes: [],
  };

  // ── Lo que no cupo en ningún campo: se guarda tal cual en "Otros datos del Excel" para no perder nada ──
  // (textos junto a un insumo, notas de la proporción real o de las unidades cortadas, notas sueltas…).
  const plano = (x) => normal(x).replace(/[^A-Z0-9]/g, '');
  const guardado = plano(JSON.stringify(datos));
  // Valores sueltos guardados (para los números: "9000" no cuenta solo por aparecer dentro de otro número).
  const valores = new Set();
  const juntar = (x) => {
    if (x === null || x === undefined) return;
    if (typeof x === 'object') Object.values(x).forEach(juntar);
    else String(x).split(/[\s/·,;:()]+/).forEach((p) => p && valores.add(plano(p)));
  };
  juntar(datos);
  const otros = [];
  for (let f = 0; f < filas.length; f++) {
    for (let c = 0; c < (filas[f]?.length ?? 0); c++) {
      const v = celda(f, c);
      if (v === null || v === '') continue;
      if (f === 0 && c === 0 && typeof v === 'number') continue; // código fijo de la plantilla (2504)
      const t = textoDe(v);
      const k = plano(t);
      if (!k) continue;
      const esFecha = v instanceof Date || (typeof v === 'string' && fechaDe(v));
      if (esFecha) {
        const iso = fechaDe(v) ?? '';
        const dma = iso.split('-').reverse().join('/');
        if (guardado.includes(plano(iso)) || guardado.includes(plano(dma)) || guardado.includes(k)) continue;
      } else if (typeof v === 'number') {
        if (valores.has(k)) continue;
        // El TOTAL que cuadra con la suma no se guarda aparte.
        if (['TOTAL', 'TOTALES'].includes(etiqueta(posTallas?.f ?? -1, c))) continue;
      } else if (ETIQUETAS.has(normal(t)) || TALLAS_SUELTAS.test(normal(t)) || guardado.includes(k)) continue;
      // Rótulo: lo que haya en la columna A de esa fila o, si no, de la fila de arriba más cercana.
      let rotulo = '';
      for (let g = f; g >= Math.max(0, f - 6) && !rotulo; g--) {
        const r = c > 0 || g < f ? txt(g, 0) : '';
        if (r && plano(r) !== k && !normal(r).startsWith('FICHA TECNICA')) rotulo = r;
      }
      otros.push(rotulo ? `${rotulo}: ${t}` : t);
    }
  }
  if (otros.length) {
    datos.especificaciones = corta([datos.especificaciones, `Otros datos del Excel: ${otros.join(' · ')}`].filter(Boolean).join('\n'), 5000);
  }
  return { ok: true, datos, advertencias, hoja: laHoja.nombre };
}
