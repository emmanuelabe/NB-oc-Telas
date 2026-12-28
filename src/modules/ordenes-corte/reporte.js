// Datos del reporte de una orden de corte que se calculan igual en pantalla, en Excel y en PDF.
import { formatoNumero } from '@/lib/formato';

const m = (v) => (v === null || v === undefined ? '—' : `${formatoNumero(v)} m`);
const r2 = (v) => Math.round(v * 100) / 100;

/**
 * Rollos de la orden con lo que se usó de cada uno: sus salidas de bodega y, si hay, los rollos del
 * tendido que nunca salieron (órdenes de antes del cambio), como "sin anotar".
 * usados: texto para mostrar ('Todo', '19,6 m' o ''); metrosUsados: el número, si se anotó.
 */
export function rollosUsados(o, salidas) {
  const conSalida = new Set(salidas.map((s) => `${s.rollo.tipo}-${s.rollo.id}`));
  const filas = salidas.map((s) => ({
    clave: `s${s.id}`,
    codigo: s.rollo.codigo,
    tela: s.rollo.color ? `${s.rollo.tela} · ${s.rollo.color}` : s.rollo.tela,
    origen: s.rollo.pedido ? `OC ${s.rollo.pedido} · ${s.rollo.numero} de ${s.rollo.total}` : 'Sin OC',
    tenia: s.metrosAntes,
    usados: s.cerradoEn ? (s.gastoTodo && s.metrosUsados === null ? 'Todo' : m(s.metrosUsados)) : '',
    metrosUsados: s.cerradoEn ? s.metrosUsados ?? null : null,
    quedan: s.cerradoEn ? s.metrosQuedan ?? 0 : null,
    estado: !s.cerradoEn ? 'corte' : (s.metrosQuedan ?? 0) > 0 ? 'bodega' : 'agotado',
  }));
  for (const t of o.tendidos) {
    for (const x of t.rollos) {
      if (conSalida.has(`${x.tipo}-${x.id}`)) continue;
      filas.push({
        clave: `t${x.tipo}${x.id}`,
        codigo: x.codigo,
        tela: x.color ? `${x.tela} · ${x.color}` : x.tela,
        origen: x.pedido ? `OC ${x.pedido} · ${x.numero} de ${x.total}` : 'Sin OC',
        tenia: x.metros,
        usados: '',
        metrosUsados: null,
        quedan: null,
        estado: 'sin-anotar',
      });
    }
  }
  return filas;
}

/**
 * Rollos de una fila de la tabla de prendas: "Rollos R-00012, R-00013", los que se tendieron de su tela y
 * color. Las hojas viejas tenían una fila por rollo: ahí sale solo el suyo.
 */
export function codigosDeTela(o, fila) {
  const codigos = fila.rollo
    ? [fila.rollo]
    : o.tendidos.filter((t) => t.tela === fila.tela && (t.color || '') === (fila.color || '')).flatMap((t) => t.rollos.map((r) => r.codigo));
  return codigos.length ? `${codigos.length === 1 ? 'Rollo' : 'Rollos'} ${codigos.join(', ')}` : '';
}

/** Cómo se dice el estado de cada rollo. */
export const TEXTO_ESTADO_ROLLO = {
  bodega: 'Volvió a bodega',
  agotado: 'Agotado',
  corte: 'En corte · falta anotar',
  'sin-anotar': 'Falta anotar',
};

/** Totales de los rollos usados: lo que tenían, lo que se usó y lo que volvió a bodega. */
export function resumenUso(rollos, salidas) {
  const cerradas = salidas.filter((s) => s.cerradoEn);
  return {
    porAnotar: rollos.filter((r) => r.estado === 'corte' || r.estado === 'sin-anotar').length,
    cerradas,
    usoTotal: {
      tenia: r2(rollos.reduce((a, r) => a + (r.tenia ?? 0), 0)),
      usados: r2(cerradas.reduce((a, s) => a + (s.metrosUsados ?? 0), 0)),
      quedan: r2(cerradas.reduce((a, s) => a + (s.metrosQuedan ?? 0), 0)),
    },
  };
}

/** Trazos que se usan en la orden (las columnas de capas que tienen algo). */
export function trazosUsados(o) {
  const usados = Math.max(
    1,
    ...o.trazos.map((t, i) => (t.largo || t.espigas ? i + 1 : 0)),
    ...o.tendidos.map((t) => Math.max(0, ...t.capas.map((c, i) => (c ? i + 1 : 0)))),
  );
  return o.trazos.slice(0, usados);
}
