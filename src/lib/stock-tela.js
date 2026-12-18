// ¿Hay tela en bodega para una orden? Cruza las telas de la ficha técnica (texto, ej. "GHANDAY NEGRO")
// con el catálogo de telas y lo que hay en bodega de cada una (existenciasTelas en inventario).
// Sirve en el servidor y en el navegador: no consulta la base de datos.

// "Jacquard rosado" y "JACQUARD ROSADO" se comparan sin tildes ni mayúsculas.
export const normal = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
const r2 = (n) => Math.round(n * 100) / 100;

/** Número escrito en la ficha ("0,85", "1.2 m") o null. */
export function numeroFicha(texto) {
  const m = String(texto ?? '').replace(',', '.').match(/\d+(\.\d+)?/);
  const n = m ? Number(m[0]) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Prendas que pide la ficha: la suma de la proporción de cada talla (0 si no la trae). */
export function prendasDeFicha(tallas) {
  return (Array.isArray(tallas) ? tallas : []).reduce((s, t) => s + (numeroFicha(t?.proporcion) ?? 0), 0);
}

/**
 * Busca una tela de la ficha en el catálogo con existencias ([{ id, referencia, color, metros, rollos }]).
 * La referencia es la del catálogo que coincide o con la que empieza el nombre (ej. "GHANDAY NEGRO" ->
 * GHANDAY) y el color es el de la ficha o lo que sigue al nombre ("NEGRO"). Si el color no está en el
 * catálogo se suman todos los colores de esa referencia.
 * Devuelve null si la tela no está en el catálogo, o { referencia, color, todosLosColores, metros, rollos }.
 */
export function buscarTela(tela, color, catalogo) {
  const nombre = normal(tela);
  if (!nombre) return null;
  const refs = [...new Set(catalogo.map((t) => t.referencia))];
  const ref =
    refs.find((r) => normal(r) === nombre) ??
    refs.filter((r) => nombre.startsWith(`${normal(r)} `)).sort((a, b) => b.length - a.length)[0];
  if (!ref) return null;
  const deRef = catalogo.filter((t) => t.referencia === ref);
  const resto = nombre.slice(normal(ref).length).trim();
  const buscado = normal(color) || resto;
  const delColor = buscado ? deRef.filter((t) => normal(t.color) === buscado) : [];
  const lista = delColor.length ? delColor : deRef;
  return {
    referencia: ref,
    color: delColor.length ? delColor[0].color : '',
    todosLosColores: !delColor.length && deRef.length > 1,
    metros: r2(lista.reduce((s, t) => s + (t.metros || 0), 0)),
    rollos: lista.reduce((s, t) => s + (t.rollos || 0), 0),
  };
}

/** Sin nada en bodega: ni metros ni rollos. */
export const sinStock = (enBodega) => !enBodega || (enBodega.metros <= 0.005 && !enBodega.rollos);

/**
 * Estado de la tela de cada fila de la ficha:
 * [{ tela, color, enCatalogo, enBodega, necesita, faltan, estado }]
 * estado: SIN_STOCK (no hay nada), FALTA (hay menos de lo que pide), HAY, SIN_CALCULO (hay, pero la
 * ficha no trae promedio teórico o proporción para saber cuánto pide) o NO_CATALOGO.
 */
export function telaParaOrden(orden, catalogo) {
  const prendas = prendasDeFicha(orden.tallas);
  return (Array.isArray(orden.telas) ? orden.telas : [])
    .filter((f) => normal(f?.tela))
    .map((f) => {
      const enBodega = buscarTela(f.tela, f.color, catalogo);
      const promedio = numeroFicha(f.promedioTeorico);
      const necesita = promedio && prendas ? r2(promedio * prendas) : null;
      let estado = 'NO_CATALOGO';
      if (enBodega) {
        if (sinStock(enBodega)) estado = 'SIN_STOCK';
        else if (necesita === null) estado = 'SIN_CALCULO';
        else estado = enBodega.metros + 0.005 >= necesita ? 'HAY' : 'FALTA';
      }
      return {
        tela: f.tela,
        color: f.color ?? '',
        enCatalogo: Boolean(enBodega),
        enBodega,
        promedio,
        prendas,
        necesita,
        faltan: estado === 'FALTA' ? r2(necesita - enBodega.metros) : null,
        estado,
      };
    });
}

/** Resumen de una orden para la lista: el peor estado de sus telas (o null si la ficha no trae telas). */
export function resumenStock(filas) {
  if (!filas.length) return null;
  for (const e of ['SIN_STOCK', 'FALTA', 'NO_CATALOGO']) {
    const n = filas.filter((f) => f.estado === e).length;
    if (n) return { estado: e, n };
  }
  return { estado: 'HAY', n: 0 };
}

export const TEXTO_STOCK = {
  SIN_STOCK: 'No hay stock en bodega',
  FALTA: 'No alcanza',
  HAY: 'Hay tela',
  SIN_CALCULO: 'Hay tela',
  NO_CATALOGO: 'No está en el catálogo',
};
