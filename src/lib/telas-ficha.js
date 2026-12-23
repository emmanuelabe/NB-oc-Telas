// Empareja las telas escritas en la ficha técnica ("DRILL KIKI", "GHANDAY NEGRO", "EMILY - 31 NEW") con las
// del inventario ("KIKI BLACK 0999", "GHANDAY-0999 NEGRO", "EMILY-31 NEW RED"). Diseño las escribe a mano y
// en una casilla angosta: puede faltar una letra, venir el color en el nombre o quedar la palabra cortada.
import { normal } from './stock-tela';

const MAX_OPCIONES = 6;
/** Palabras con las que Diseño dice qué es la tela o para qué va, y que no están en el nombre del inventario. */
const GENERICAS = new Set(['DRIL', 'DRILL', 'DRLL', 'DENIM', 'IND', 'INDIGO', 'FORRO', 'FOR', 'TELA']);

const palabras = (t) => normal(t).replace(/[^A-Z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
/** Los códigos se comparan sin los ceros de adelante: "01" y "1". */
const codigo = (p) => (/^\d+$/.test(p) ? p.replace(/^0+(?=\d)/, '') : p);

/** Letras que cambian entre dos palabras (distancia de edición). */
function distancia(a, b) {
  let fila = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const nueva = [i];
    for (let j = 1; j <= b.length; j++) {
      nueva[j] = Math.min(fila[j] + 1, nueva[j - 1] + 1, fila[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    fila = nueva;
  }
  return fila[b.length];
}

/** Errores entre dos palabras: 0 iguales; 1 o 2 si se parecen (LINENDENIM y LINEDENIM); null si son otras. */
function errores(a, b) {
  if (codigo(a) === codigo(b)) return 0;
  const largo = Math.max(a.length, b.length);
  // Los códigos y las palabras cortas deben ser iguales.
  if (largo < 5 || /\d/.test(a + b)) return null;
  const d = distancia(a, b);
  return d <= (largo >= 7 ? 2 : 1) ? d : null;
}

/** Errores al buscar todas las palabras, en orden, dentro de `en`; la última puede venir cortada ("VERD"). null = no están. */
function enOrden(buscadas, en) {
  let total = 0;
  let desde = 0;
  for (const [i, p] of buscadas.entries()) {
    const cortada = i > 0 && i === buscadas.length - 1 && p.length >= 2 && !/\d/.test(p);
    let hallada = -1;
    for (let j = desde; j < en.length && hallada < 0; j++) {
      const e = cortada && en[j].startsWith(p) ? 0 : errores(p, en[j]);
      if (e !== null) {
        hallada = j;
        total += e;
      }
    }
    if (hallada < 0) return null;
    desde = hallada + 1;
  }
  return total;
}

/**
 * Qué tanto se parece lo escrito a una tela: { nivel, errores, adentro? } (menor es mejor) o null.
 * 0 el mismo nombre; 1 empieza igual y trae todas las palabras; 2 viene pegado a otra palabra (GHANDAYNEW)
 * o la palabra está más adelante; 3 solo es de la misma familia (o la ficha dice algo que la tela no tiene).
 */
function parecido(buscadas, { ref, color }) {
  const completa = [...ref, ...color.filter((c) => !ref.includes(c))];
  const iguales = (a, b) => a.length === b.length && a.every((p, i) => codigo(p) === codigo(b[i]));
  if (iguales(buscadas, ref) || iguales(buscadas, completa)) return { nivel: 0, errores: 0 };
  const [primera] = buscadas;
  const familia = errores(primera, completa[0]);
  if (familia !== null) {
    const e = enOrden(buscadas, completa);
    if (e !== null) return { nivel: 1, errores: e };
  }
  const pegada = primera.length >= 5 && ref[0].startsWith(primera) && ref[0] !== primera;
  if (pegada && enOrden(buscadas, [primera, ...completa.slice(1)]) !== null) return { nivel: 2, errores: 0 };
  const junto = buscadas.join('');
  if (junto.length >= 8 && completa.join('').startsWith(junto)) return { nivel: 2, errores: 0 };
  // La palabra está, pero no al empezar ("OJALILLO" en "BASE OJALILLO"): se parece, no se da por segura.
  if (/^[A-Z]{4,}$/.test(primera) && enOrden(buscadas, completa) === 0) return { nivel: 2, errores: 0, adentro: true };
  return familia === 0 || pegada ? { nivel: 3, errores: 0 } : null;
}

/**
 * Telas del catálogo ([{ referencia, color }]) que corresponden a una de la ficha:
 * - elegida: la única que coincide ({ referencia, color }), o null si ninguna o si hay varias.
 *   color: '' si la ficha no lo dice y la tela tiene varios.
 * - opciones: si no es seguro cuál es, las que se parecen, de más a menos parecida.
 */
export function buscarTelas(tela, color, catalogo) {
  const nombre = palabras(tela);
  if (!nombre.length) return { elegida: null, opciones: [] };
  const telas = catalogo.map((t) => ({ referencia: t.referencia, color: t.color ?? '', partes: { ref: palabras(t.referencia), color: palabras(t.color) } }))
    .filter((t) => t.partes.ref.length);
  const buscar = (buscadas) => {
    const porRef = new Map();
    for (const t of telas) {
      const p = parecido(buscadas, t.partes);
      const antes = porRef.get(t.referencia);
      if (p && (!antes || p.nivel < antes.nivel || (p.nivel === antes.nivel && p.errores < antes.errores))) porRef.set(t.referencia, { ...p, referencia: t.referencia });
    }
    return [...porRef.values()].sort((a, b) => a.nivel - b.nivel || a.errores - b.errores);
  };
  let sinGenericas = nombre;
  while (sinGenericas.length > 1 && GENERICAS.has(sinGenericas[0])) sinGenericas = sinGenericas.slice(1);
  // Primero con el nombre completo ("DRIL KIKI" puede ser la tela); si no está, sin la palabra genérica.
  let buscadas = nombre;
  let halladas = buscar(nombre);
  if (sinGenericas !== nombre && !(halladas[0]?.nivel <= 1)) {
    const otras = buscar(sinGenericas);
    if (otras.length) [buscadas, halladas] = [sinGenericas, otras];
  }
  if (!halladas.length) return { elegida: null, opciones: [] };

  // El color de la ficha (su casilla o el que viene en el nombre) entre los de esa tela.
  const conColor = ({ referencia }) => {
    const suyas = telas.filter((t) => t.referencia === referencia);
    const colores = [...new Set(suyas.map((t) => t.color))];
    const dicho = palabras(color);
    const enNombre = buscadas.slice(1);
    const es = (exacto) => (c) => {
      const p = palabras(c);
      if (!p.length) return false;
      const lista = dicho.length ? dicho : enNombre.slice(-p.length);
      if (lista.length !== p.length) return false;
      const e = lista.map((x, i) => errores(x, p[i]));
      return e.every((x) => x !== null && (!exacto || x === 0));
    };
    return { referencia, color: colores.find(es(true)) ?? colores.find(es(false)) ?? (colores.length === 1 ? colores[0] : '') };
  };

  // Las que solo son de la familia no cuentan si hay otras que sí traen todo lo que dice la ficha.
  let buenas = halladas.filter((h) => h.nivel <= 2);
  if (buenas[0]?.nivel === 0) buenas = buenas.filter((h) => h.nivel === 0);
  // Si alguna está bien escrita, las que tienen letras cambiadas son otras telas.
  if (buenas.some((h) => h.errores === 0)) buenas = buenas.filter((h) => h.errores === 0);
  const segura = buenas.length === 1 && !buenas[0].adentro && buenas[0].errores <= Math.max(1, Math.floor(buscadas[0].length / 5));
  if (segura) return { elegida: conColor(buenas[0]), opciones: [] };
  return { elegida: null, opciones: (buenas.length ? buenas : halladas).slice(0, MAX_OPCIONES).map(conColor) };
}

/** La tela de `catalogo` (las de una hoja de corte) que corresponde a una de la ficha, o null si no se sabe cuál. */
export function emparejarTela(tela, color, catalogo) {
  const { elegida, opciones } = buscarTelas(tela, color, catalogo);
  return elegida ?? (opciones.length === 1 ? opciones[0] : null);
}

/**
 * Lo de cada tela de la ficha que sirve en la hoja de corte (sin precios) y su tela del inventario:
 * `enInventario` si se sabe cuál es, u `opciones` si se parece a varias. Un nombre que no cupo y sigue en
 * la fila de abajo ("GOLDEN PETALS" / "1700 BEIGE") se junta: la de abajo queda con `sigue`.
 */
export function telasDeFicha(telas, catalogo) {
  const filas = (Array.isArray(telas) ? telas : [])
    .filter((t) => normal(t?.tela))
    .map((t) => {
      const { elegida, opciones } = buscarTelas(t.tela, t.color, catalogo);
      return {
        tela: String(t.tela).trim(),
        color: String(t.color ?? '').trim(),
        ancho: String(t.ancho ?? '').trim(),
        largoTrazo: String(t.largoTrazo ?? '').trim(),
        promedioTeorico: String(t.promedioTeorico ?? '').trim(),
        enInventario: elegida,
        opciones,
        sigue: false,
      };
    });
  filas.forEach((f, i) => {
    const abajo = filas[i + 1];
    if (f.enInventario || f.sigue || !abajo || abajo.enInventario) return;
    const { elegida } = buscarTelas(`${f.tela} ${abajo.tela}`, '', catalogo);
    if (!elegida) return;
    Object.assign(f, { enInventario: elegida, opciones: [] });
    Object.assign(abajo, { opciones: [], sigue: true });
  });
  return filas;
}
