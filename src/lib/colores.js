import { normalizarBusqueda as normalizar } from './formato';

// Color aproximado del círculo según el nombre del color (si no se reconoce, gris claro).
const COLORES = [
  [/off ?white|hueso|crudo|natural|marfil|ivory/, '#f4efe3'],
  [/blanc|white/, '#ffffff'],
  [/negr|black/, '#222222'],
  [/gris|grey|gray|plata|silver|mel/, '#a3a3a3'],
  [/azul oscuro|navy|marino|indigo|denim/, '#24396b'],
  [/turques|aqua|acua|aguamarina|menta|mint/, '#5cc9c0'],
  [/celeste|cielo|sky|baby blue/, '#9cc8ec'],
  [/azul|blue|royal/, '#3f6fc4'],
  [/verde|green|oliva|militar/, '#5aa469'],
  [/amarill|yellow|mostaza/, '#f2c94c'],
  [/naranja|orange|coral|salmon|durazno|peach/, '#f2994a'],
  [/fucsia|fuchsia|magenta/, '#e0218a'],
  [/rosa|pink|palo de rosa/, '#f59ac8'],
  [/roj|red|vino|tinto|burgundy/, '#c62828'],
  [/morad|lila|violet|purple|lavanda|uva/, '#8a63c9'],
  [/beige|arena|camel|nude|kaki|khaki|taupe/, '#d9c3a0'],
  [/cafe|café|marron|brown|chocolate|tabaco/, '#7b4a2d'],
];
export function colorDe(nombre) {
  const t = normalizar(nombre ?? '');
  for (const [re, hex] of COLORES) if (re.test(t)) return hex;
  return '#e9e1e5';
}

