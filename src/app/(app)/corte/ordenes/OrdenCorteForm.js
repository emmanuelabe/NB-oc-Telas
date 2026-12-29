'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { formatoNumero, formatoFechaHora } from '@/lib/formato';
import {
  TALLAS_CORTE,
  TRAZOS_INICIALES,
  MAX_TRAZOS,
  totalColor,
  totalesPorTalla,
  metrosExtendidos,
  diferenciaCalculada,
  sobranteFaltante,
  resumenTendido,
  textoDiferencia,
  leerCodigoRollo,
  codigoOrdenCorte,
  TIEMPO_MINIMO_CORTE,
  formatoDuracion,
} from '@/lib/corte';
import Temporizador from '@/components/Temporizador';
import { TALLAS_FICHA } from '@/lib/ficha';
import { calcularUso } from '@/modules/salidas-rollo/saldo';
import { leerCodigoQr, slugTipo } from '@/lib/reglas';
// La misma cámara del escáner de Telas (lee el QR con la cámara del celular o del computador).
import { Camara, avisar } from '@/app/(app)/telas/escanear/EscanerInventario';
import { sinStock } from '@/lib/stock-tela';
import { telasDeFicha } from '@/lib/telas-ficha';
import { prendasPorTalla, tallasDeHoja } from '@/lib/tallas';
import { escribirNumero, leerNumero } from '@/lib/numeros';
import CampoNumero from '@/components/CampoNumero';
import Buscador from '@/components/Buscador';

const aTexto = (v) => (v === null || v === undefined ? '' : String(v));
const colorVacio = (tela = '', color = '') => ({ tela, color, tallas: {}, observacion: '' });
const tendidoVacio = (numTrazos) => ({
  rollos: [],
  nuevoRollo: '',
  errorRollo: '',
  tela: '',
  color: '',
  metros: '',
  capas: Array(numTrazos).fill(''),
  retazo: '',
  sesgo: '',
  // Escritos a mano; vacíos = los que da la cuenta.
  extendidosReal: '',
  sobranReal: '',
  faltanReal: '',
});
const lleno = (v) => String(v ?? '').trim() !== '';
/** ¿La fila del tendido ya tiene algo escrito, además de la tela? */
const conDatosTendido = (t) =>
  t.rollos.length > 0 || t.capas.some(lleno) || [t.metros, t.retazo, t.sesgo, t.extendidosReal, t.sobranReal, t.faltanReal].some(lleno);
/** Sobrante (negativo) o faltante (positivo) escrito a mano en una fila del tendido, o null. */
const diferenciaEscrita = (t) => (lleno(t.faltanReal) ? Number(t.faltanReal) : lleno(t.sobranReal) ? -Number(t.sobranReal) || 0 : null);
const trazoVacio = () => ({ largo: '', espigas: '' });
const sinTallas = (c) => !Object.values(c.tallas ?? {}).some((v) => String(v ?? '').trim());
/**
 * Prendas (paso 3): una fila por cada tela y color de la orden, no por rollo; sus rollos con QR salen
 * debajo. Si la tela ya tiene fila, queda igual; si hay una fila sin tallas de esa tela sin color, o
 * una vacía, se usa esa; si no, se agrega. Las tallas las llena el encargado.
 */
const conFilaDeTela = (colores, tela, color = '') => {
  if (colores.some((c) => c.tela === tela && (!color || (c.color || '') === color))) return colores;
  let i = colores.findIndex((c) => sinTallas(c) && c.tela === tela && !c.color);
  if (i < 0) i = colores.findIndex((c) => sinTallas(c) && !c.tela && !c.color);
  if (i >= 0) return colores.map((c, j) => (j === i ? { ...c, tela, color } : c));
  return [...colores, colorVacio(tela, color)];
};
/** Las hojas viejas tenían una fila de prendas por rollo: las de una misma tela y color se juntan en una. */
const unirPorTela = (filas) => {
  const unidas = [];
  for (const { rollo, ...c } of filas) {
    const otra = rollo && unidas.find((u) => u.deRollo && u.tela === c.tela && u.color === c.color);
    if (!otra) {
      unidas.push({ ...c, deRollo: Boolean(rollo) });
      continue;
    }
    for (const [t, n] of Object.entries(c.tallas ?? {})) otra.tallas = { ...otra.tallas, [t]: (Number(otra.tallas[t]) || 0) + (Number(n) || 0) };
    otra.observacion = [...new Set([otra.observacion, c.observacion].filter(Boolean))].join('; ').slice(0, 300);
  }
  return unidas.map(({ deRollo, ...c }) => c);
};
// Lo anotado de un rollo en el formulario: metros usados, "se gastó todo" o (sin metros) cuántos quedaron.
const usoVacio = { usados: '', gastoTodo: false, quedan: '' };
const usoInicial = (uso) =>
  !uso || uso.abierto
    ? usoVacio
    : uso.gastoTodo
      ? { ...usoVacio, gastoTodo: true }
      : { usados: aTexto(uso.usados), gastoTodo: false, quedan: aTexto(uso.quedan) };
// "" -> null; "12,5" -> 12.5
const leerMetros = (v) => {
  const t = String(v ?? '').trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

/** Tallas de la ficha técnica de la orden de trabajo (las de Diseño, o las de siempre si no trae). */
function tallasDeFicha(ot) {
  const lista = (Array.isArray(ot?.tallas) ? ot.tallas : [])
    .map((t) => ({ talla: String(t.talla ?? '').trim().toUpperCase(), proporcion: String(t.proporcion ?? ''), real: String(t.real ?? ''), total: aTexto(t.totalReal) }))
    .filter((t) => t.talla);
  return lista.length ? lista : TALLAS_FICHA.map((talla) => ({ talla, proporcion: '', real: '', total: '' }));
}

/** Largos de trazo que trae la ficha ("3,65 m"), sin repetir: [{ largo, telas }]. El primero es el trazo 1, y así. */
function largosDeFicha(ot) {
  const largos = [];
  for (const t of Array.isArray(ot?.telas) ? ot.telas : []) {
    const m = String(t?.largoTrazo ?? '').trim().match(/^([\d.,]+)\s*(m|mt|mts|metros)?\.?$/i);
    const largo = m ? leerNumero(m[1]) : null;
    if (!(largo > 0 && largo <= 100)) continue;
    const igual = largos.find((x) => x.largo === largo);
    if (igual) igual.telas.push(t.tela);
    else largos.push({ largo, telas: [t.tela] });
  }
  return largos.slice(0, MAX_TRAZOS);
}

/** Estado inicial del formulario (vacío, a partir de una orden guardada o de una orden de trabajo). */

function estadoInicial(inicial, hoy, ordenTrabajo = null) {
  // Trazos de la orden (las guardadas traen los suyos; una nueva empieza con 3).
  const largos = inicial ? [] : largosDeFicha(ordenTrabajo);
  const numTrazos = Math.max(TRAZOS_INICIALES, inicial?.trazos?.length ?? 0, largos.length);
  const ot = ordenTrabajo ?? inicial?.ordenTrabajo ?? null;
  return {
    // Proporción real y total de prendas por talla (solo en la hoja de una orden de trabajo). Vacíos:
    // salió lo que decía la ficha.
    tallasReal: ot ? Object.fromEntries(tallasDeFicha(ot).map((t) => [t.talla, t.real])) : {},
    tallasTotal: ot ? Object.fromEntries(tallasDeFicha(ot).map((t) => [t.talla, t.total])) : {},
    fecha: inicial?.fecha ?? hoy,
    referencia: inicial?.referencia ?? '',
    // La hoja de cierre de una orden de trabajo lleva la OP de esa orden.
    op: inicial?.op ?? ordenTrabajo?.op ?? '',
    telas: inicial?.telas ?? [],
    // Lo que ya dice la ficha técnica de la orden de trabajo no se vuelve a escribir.
    color: inicial?.color ?? (ordenTrabajo?.colores ?? []).join(', ').slice(0, 200),
    descripcion: inicial?.descripcion ?? String(ordenTrabajo?.descripcion ?? '').slice(0, 300),
    observaciones: inicial?.observaciones ?? '',
    tiempoSegundos: inicial?.tiempoSegundos ?? 0,
    cronometroDesde: inicial?.cronometroDesde ?? null,
    lotesDiferentes: inicial?.lotesDiferentes ?? false,
    autorizadoPor: inicial?.autorizadoPor ?? '',
    cortadorIds: (inicial?.cortadores ?? []).map((c) => c.id),
    colores: inicial?.colores?.length
      ? unirPorTela(inicial.colores).map((c) => ({
          tela: c.tela ?? '',
          color: c.color,
          observacion: c.observacion ?? '',
          tallas: Object.fromEntries(TALLAS_CORTE.map((t) => [t, aTexto(c.tallas?.[t])])),
        }))
      : [colorVacio()],
    trazos: Array.from({ length: numTrazos }, (_, i) => ({
      largo: aTexto(inicial?.trazos?.[i]?.largo ?? largos[i]?.largo),
      // Llegó de la ficha y nadie lo ha cambiado: si ese trazo no se tiende, no se guarda.
      deFicha: Boolean(largos[i]),
      espigas: inicial?.trazos?.[i]?.espigas ?? '',
    })),
    tendidos: inicial?.tendidos?.length
      ? inicial.tendidos.map((t) => ({
          rollos: (t.rollos ?? []).map((x) => ({ tipo: x.tipo, id: x.id, ...usoInicial(x.uso) })),
          nuevoRollo: '',
          errorRollo: '',
          tela: t.tela,
          color: t.color ?? '',
          metros: aTexto(t.metros),
          capas: Array.from({ length: numTrazos }, (_, i) => aTexto(t.capas?.[i])),
          retazo: aTexto(t.retazo),
          sesgo: aTexto(t.sesgo),
          extendidosReal: aTexto(t.extendidosReal),
          sobranReal: (t.diferenciaReal ?? null) !== null && t.diferenciaReal <= 0 ? aTexto(Math.abs(t.diferenciaReal)) : '',
          faltanReal: t.diferenciaReal > 0 ? aTexto(t.diferenciaReal) : '',
        }))
      : [tendidoVacio(numTrazos)],
  };
}

/**
 * Formulario de la orden de corte, organizado como la hoja de papel:
 * 1) encabezado, 2) prendas por tela, color y talla, 3) trazos, 4) tendido de cada tela.
 * Los totales, metros extendidos y sobrantes/faltantes se calculan solos (y se pueden escribir a mano).
 */
export default function OrdenCorteForm({
  inicial = null,
  hoy,
  opciones,
  guardar,
  textoBoton = 'Guardar orden de corte',
  ordenTrabajo = null,
  rollosExtendido = [],
}) {
  // Hoja de cierre de una orden de trabajo (nueva o ya guardada): su tiempo y su personal salen de
  // los subprocesos, así que no lleva cronómetro ni se escogen los cortadores.
  const ot = ordenTrabajo ?? inicial?.ordenTrabajo ?? null;
  const router = useRouter();
  const [enviando, iniciar] = useTransition();
  const [errores, setErrores] = useState([]);
  // Rollo cuya información se está viendo (doble clic en un rollo del tendido).
  const [verRollo, setVerRollo] = useState(null);
  // Campo de escaneo del QR en "Datos de la orden": lo escrito, el aviso de error y el de éxito.
  const [escaneo, setEscaneo] = useState({ texto: '', error: '', ok: '' });
  // Si se escanea el QR de una tela (no de un rollo): sus rollos del inventario, para escoger cuál se usa.
  const [elegirRollo, setElegirRollo] = useState(null);
  // Cámara para escanear el QR del rollo (se prende con el botón) y su pausa tras cada lectura.
  const [camaraAbierta, setCamaraAbierta] = useState(false);
  const [pausaCamara, setPausaCamara] = useState(false);
  const [d, setD] = useState(() => estadoInicial(inicial, hoy, ordenTrabajo));

  // Desde "Anotar lo usado" (vista de la orden) se llega directo a la tabla de cuánto se usó.
  useEffect(() => {
    if (window.location.hash === '#uso-rollos') document.getElementById('uso-rollos')?.scrollIntoView({ block: 'start' });
  }, []);

  const cambiar = (campo, valor) => setD((x) => ({ ...x, [campo]: valor }));
  const cambiarFila = (lista, i, cambios) =>
    setD((x) => ({ ...x, [lista]: x[lista].map((f, j) => (j === i ? { ...f, ...cambios } : f)) }));
  const quitarFila = (lista, i) => setD((x) => ({ ...x, [lista]: x[lista].filter((_, j) => j !== i) }));

  // Rollos del inventario por clave "R-12" / "SOC-3" (incluye los que ya tenía esta orden).
  // Primero los rollos que ya tiene la orden (con los metros que tenían para ella), luego el inventario.
  const rollosPorClave = useMemo(() => {
    const mapa = new Map();
    for (const t of inicial?.tendidos ?? []) for (const r of t.rollos ?? []) mapa.set(`${r.tipo}-${r.id}`, r);
    for (const r of opciones.rollos ?? []) if (!mapa.has(`${r.tipo}-${r.id}`)) mapa.set(`${r.tipo}-${r.id}`, r);
    return mapa;
  }, [opciones.rollos, inicial]);
  const infoRollo = (r) => rollosPorClave.get(`${r.tipo}-${r.id}`) ?? null;
  // Telas (colores) de una referencia, ej. LICRA -> LICRA · Azul, LICRA · Rojo.
  const telasDeRef = (ref) => (opciones.catalogo ?? []).filter((t) => t.referencia === ref);
  // Telas (referencia + color) de todas las telas escogidas para la orden.
  const telasDeOrden = (opciones.catalogo ?? []).filter((t) => d.telas.includes(t.referencia));
  const coloresDe = (ref) => [...new Set(telasDeRef(ref).map((t) => t.color))];
  // Sin nada en bodega (ni metros ni rollos) en ninguno de sus colores.
  const sinStockRef = (ref) => telasDeRef(ref).length > 0 && telasDeRef(ref).every((t) => sinStock(t));
  // Si ya hay rollos de esa tela en la hoja, la tela salió de bodega para esta orden: no se avisa.
  const conRollosEnHoja = (ref) => d.tendidos.some((t) => t.tela === ref && t.rollos?.length);
  // Una tela en un color (o sin color) sin nada en bodega.
  const sinStockColor = (ref, color) => {
    const t = telasDeRef(ref).find((x) => x.color === (color ?? ''));
    return Boolean(t) && sinStock(t);
  };

  /**
   * Cambia las telas de la orden. Al agregar una tela se agrega al tendido una fila por cada color
   * de esa tela y una en las prendas; al quitarla se quitan sus filas del tendido (preguntando si
   * tenían datos) y las prendas de esa tela que ya tenían tallas quedan sin tela.
   */
  const ponerTelas = (nuevas) => {
    const quitadas = d.telas.filter((t) => !nuevas.includes(t));
    const agregadas = nuevas.filter((t) => !d.telas.includes(t));
    const conDatos = d.tendidos.some((t) => quitadas.includes(t.tela) && conDatosTendido(t));
    if (conDatos && !window.confirm(`Se quitan del tendido las filas de ${quitadas.join(', ')} (con sus rollos y capas). ¿Seguir?`)) return false;
    setD((x) => {
      // Filas del tendido: se quitan las de telas quitadas y las vacías sin tela; se agregan las nuevas.
      const quedan = x.tendidos.filter((t) => !quitadas.includes(t.tela) && (t.tela || t.rollos.length || t.metros));
      const nuevasFilas = agregadas.flatMap((ref) =>
        telasDeRef(ref).map((t) => ({ ...tendidoVacio(x.trazos.length), tela: t.referencia, color: t.color })),
      );
      const tendidos = [...quedan, ...nuevasFilas];
      const unica = nuevas.length === 1 ? nuevas[0] : '';
      let colores = x.colores
        .filter((c) => !quitadas.includes(c.tela) || !sinTallas(c))
        .map((c) => (quitadas.includes(c.tela) ? { ...c, tela: unica, color: '' } : !c.tela && unica ? { ...c, tela: unica } : c));
      // Cada tela nueva llega con su fila en las prendas (con su color, si solo tiene uno).
      for (const ref of agregadas) colores = conFilaDeTela(colores, ref, coloresDe(ref).length === 1 ? coloresDe(ref)[0] : '');
      return {
        ...x,
        telas: nuevas,
        tendidos: tendidos.length ? tendidos : [tendidoVacio(x.trazos.length)],
        colores: colores.length ? colores : [colorVacio()],
      };
    });
    return true;
  };

  // Telas de la ficha técnica con la del inventario que les corresponde.
  const telasOt = useMemo(() => telasDeFicha(ot?.telas, opciones.catalogo ?? []), [ot?.telas, opciones.catalogo]);
  // La del inventario que ya se sabe para una de la ficha: la que coincide o, si se parecía a varias, la escogida.
  const telaDeFicha = (f, telas = d.telas) => f.enInventario ?? f.opciones.find((o) => telas.includes(o.referencia)) ?? null;
  // La referencia la pone la hoja (la primera tela de la ficha) mientras no la escojan a mano.
  const referenciaAMano = useRef(Boolean(inicial));
  /**
   * Pone en la hoja telas de la ficha que están en el inventario (`halladas`): cada una llega con su fila en
   * las prendas y en el tendido, en el color de la ficha. Si la ficha no dice el color, se ponen los de los
   * rollos que ya se escanearon (`rollos`) o, si no hay, los que tienen tela en bodega.
   */
  const conTelasDeFicha = (x, halladas, rollos) => {
    let { tendidos, colores } = x;
    for (const { referencia, color } of halladas) {
      const deRollos = rollos.map(infoRollo).filter((r) => r?.tela === referencia).map((r) => r.color ?? '');
      const enBodega = telasDeRef(referencia).filter((t) => !sinStock(t)).map((t) => t.color);
      const suyos = color ? [color] : deRollos.length ? deRollos : enBodega.length ? enBodega : coloresDe(referencia);
      for (const c of new Set(suyos)) {
        if (!tendidos.some((t) => t.tela === referencia && t.color === c)) tendidos = [...tendidos, { ...tendidoVacio(x.trazos.length), tela: referencia, color: c }];
      }
      colores = conFilaDeTela(colores, referencia, color || (suyos.length === 1 ? suyos[0] : ''));
    }
    if (halladas.length) tendidos = tendidos.filter((t) => t.tela || conDatosTendido(t));
    const telas = [...new Set([...x.telas, ...halladas.map((t) => t.referencia)])];
    // La referencia es la primera tela de la ficha, aunque se escoja después que las otras.
    const primera = telasOt[0] && telaDeFicha(telasOt[0], telas);
    const referencia = (!referenciaAMano.current && primera?.referencia) || x.referencia || telas[0] || '';
    return { ...x, telas, tendidos, colores, referencia };
  };
  /** Las de la ficha que ya se saben: las que coinciden y, de las que se parecen a varias, la del rollo escaneado. */
  const telasSeguras = (rollos) => {
    const deRollos = new Set(rollos.map(infoRollo).filter(Boolean).map((r) => r.tela));
    return telasOt.map((f) => {
      const suyas = f.opciones.filter((o) => deRollos.has(o.referencia));
      return f.enInventario ?? (suyas.length === 1 ? suyas[0] : null);
    }).filter(Boolean);
  };

  // Hoja de una orden de trabajo: arranca con las telas de su ficha técnica y con los rollos que se
  // escanearon en Extendido, cada uno en la fila de su tela y color del tendido.
  const llegoFicha = useRef(false);
  const [rollosTraidos, setRollosTraidos] = useState(0);
  useEffect(() => {
    if (llegoFicha.current) return;
    llegoFicha.current = true;
    const pendientes = inicial ? rollosExtendido : ordenTrabajo?.rollosExtendido ?? [];
    if (!inicial && ordenTrabajo) setD((x) => conTelasDeFicha(x, telasSeguras(pendientes), pendientes));
    if (pendientes.length) {
      setD((x) => meterRollos(x, pendientes));
      setRollosTraidos(pendientes.length);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /**
   * Pone en el tendido los rollos dados ([{ tipo, id }]) que aún no estén: en la fila de su tela y
   * color (si no hay, se crea). La tela también queda en las prendas, una sola vez aunque tenga varios rollos.
   */
  const meterRollos = (x, lista) => {
    let { tendidos, telas, colores: filasColor } = x;
    const ya = new Set(tendidos.flatMap((t) => t.rollos.map((r) => `${r.tipo}-${r.id}`)));
    for (const r of lista) {
      const info = rollosPorClave.get(`${r.tipo}-${r.id}`);
      if (!info || ya.has(`${r.tipo}-${r.id}`)) continue;
      ya.add(`${r.tipo}-${r.id}`);
      if (!telas.includes(info.tela)) telas = [...telas, info.tela];
      filasColor = conFilaDeTela(filasColor, info.tela, info.color ?? '');
      let i = tendidos.findIndex((t) => mismaTela(info, t));
      if (i < 0) {
        const fila = { ...tendidoVacio(x.trazos.length), tela: info.tela, color: info.color ?? '' };
        const vacia = tendidos.findIndex((t) => !t.tela && !conDatosTendido(t));
        tendidos = vacia >= 0 ? tendidos.map((t, j) => (j === vacia ? fila : t)) : [...tendidos, fila];
        i = vacia >= 0 ? vacia : tendidos.length - 1;
      }
      const rollos = [...tendidos[i].rollos, { tipo: info.tipo, id: info.id, ...usoVacio }];
      tendidos = tendidos.map((t, j) => (j === i ? { ...t, rollos, metros: metrosDeRollos(rollos, t.metros) } : t));
    }
    return { ...x, telas, tendidos, colores: filasColor, referencia: x.referencia || telas[0] || '' };
  };
  const nombreTela = (tela, color) => (color ? `${tela} · ${color}` : tela);
  const mismaTela = (info, t) => info.tela === t.tela && (info.color || '') === (t.color || '');
  const usados = new Set(d.tendidos.flatMap((t) => t.rollos.map((r) => `${r.tipo}-${r.id}`)));

  // Metros de una tela = suma de sus rollos (si todos tienen metros); si no, se dejan como estaban.
  const metrosDeRollos = (rollos, actual) => {
    if (!rollos.length) return actual;
    const infos = rollos.map(infoRollo);
    if (infos.some((x) => !x || x.metros === null)) return actual;
    return String(Math.round(infos.reduce((s, x) => s + x.metros, 0) * 100) / 100);
  };

  // Agrega un rollo a una tela (escrito, escogido de la lista o escaneado con la pistola).
  // Devuelve true si quedó agregado (para el pitido de bien o de error).
  const agregarRollo = (i, texto) => {
    // El Enter que manda la pistola después de un código ya agregado llega vacío: no borra el aviso.
    if (!String(texto ?? '').trim()) return false;
    const t = d.tendidos[i];
    // Primero se escoge la tela (referencia) de la fila; sin ella no se agregan rollos.
    if (!t.tela.trim()) {
      cambiarFila('tendidos', i, { nuevoRollo: '', errorRollo: 'Primero escoge la tela (referencia)' });
      return false;
    }
    const leido = leerCodigoRollo(texto);
    const info = leido ? rollosPorClave.get(`${leido.tipo}-${leido.id}`) : null;
    if (!info) {
      // El campo queda limpio: si no, el siguiente código de la pistola se pegaría al incorrecto.
      cambiarFila('tendidos', i, { nuevoRollo: '', errorRollo: `Código incorrecto: "${texto.trim()}" no es de ningún rollo del inventario` });
      return false;
    }
    // El rollo debe ser de la tela escogida en esa fila.
    if (!mismaTela(info, t)) {
      cambiarFila('tendidos', i, {
        nuevoRollo: '',
        errorRollo: `${info.codigo} es de ${nombreTela(info.tela, info.color)}, no de ${nombreTela(t.tela, t.color)}`,
      });
      return false;
    }
    if (usados.has(`${info.tipo}-${info.id}`)) {
      cambiarFila('tendidos', i, { nuevoRollo: '', errorRollo: `${info.codigo} ya está en el tendido` });
      return false;
    }
    // Un rollo en corte en otra orden no se puede usar hasta que allá anoten cuánto se usó.
    if (info.enCorte) {
      cambiarFila('tendidos', i, { nuevoRollo: '', errorRollo: `${info.codigo} está en corte en la orden ${info.enCorte}: primero anoten allá cuánto se usó` });
      return false;
    }
    if (info.metros === 0) {
      cambiarFila('tendidos', i, { nuevoRollo: '', errorRollo: `${info.codigo} ya se gastó todo (0 m)` });
      return false;
    }
    const rollos = [...t.rollos, { tipo: info.tipo, id: info.id, ...usoVacio }];
    cambiarFila('tendidos', i, {
      rollos,
      nuevoRollo: '',
      errorRollo: '',
      metros: metrosDeRollos(rollos, t.metros),
    });
    setD((x) => ({ ...x, colores: conFilaDeTela(x.colores, info.tela, info.color ?? '') }));
    return true;
  };
  const quitarRollo = (i, k) => {
    const t = d.tendidos[i];
    const rollos = t.rollos.filter((_, j) => j !== k);
    cambiarFila('tendidos', i, { rollos, errorRollo: '', metros: rollos.length ? metrosDeRollos(rollos, t.metros) : t.metros });
    // Si era el único rollo de una tela que no pide la ficha, su fila de prendas (sin llenar) también se quita.
    const quedan = rollos.length > 0 || d.tendidos.some((o, j) => j !== i && o.tela === t.tela && o.color === t.color && o.rollos.length);
    if (quedan || telasOt.some((f) => telaDeFicha(f)?.referencia === t.tela)) return;
    setD((x) => {
      const colores = x.colores.filter((c) => c.tela !== t.tela || (c.color || '') !== (t.color || '') || !sinTallas(c) || c.observacion);
      return { ...x, colores: colores.length ? colores : [colorVacio()] };
    });
  };
  // Rollos con QR de una tela y color: "R-00012, R-00013".
  const codigosDe = (c) =>
    d.tendidos.filter((t) => t.tela && t.tela === c.tela && (t.color || '') === (c.color || '')).flatMap((t) => t.rollos.map((r) => infoRollo(r)?.codigo ?? r.id));
  /**
   * Escaneo del QR en "Datos de la orden": registra el rollo en la orden. Su tela (referencia) se
   * agrega sola a las telas de la orden (y como referencia si aún no hay), y el rollo pasa a la fila
   * de su tela y color en el tendido (si no hay fila, se crea). Al final, en "¿Cuánto se usó?", se
   * anota lo cortado y eso se descuenta del inventario.
   */
  const escanearRollo = (texto) => {
    if (!String(texto ?? '').trim()) return false;
    const leido = leerCodigoRollo(texto);
    const info = leido ? rollosPorClave.get(`${leido.tipo}-${leido.id}`) : null;
    // QR de una tela en su color ("NB-COLOR:<id>") o de la tela de un pedido ("NB-PED:<id>"):
    // no dice qué rollo es, así que se agrega la tela y se muestran sus rollos para escoger.
    if (!info && !leido) {
      const qr = leerCodigoQr(texto);
      const todos = opciones.rollos ?? [];
      let tela = null; // { referencia, color } (color null = todos los colores de la referencia)
      let candidatos = [];
      if (qr?.telaId) {
        tela = (opciones.catalogo ?? []).find((t) => t.id === qr.telaId) ?? null;
        if (tela) candidatos = todos.filter((r) => mismaTela(r, { tela: tela.referencia, color: tela.color }));
      } else if (qr?.ordenDetalleId) {
        candidatos = todos.filter((r) => r.ordenDetalleId === qr.ordenDetalleId);
        if (candidatos.length) tela = { referencia: candidatos[0].tela, color: candidatos[0].color };
      } else if (qr?.tipo || qr?.referencia) {
        // QR de la referencia (NB-TIPO / NB-TELA) o el nombre escrito: todos sus colores.
        const ref = (opciones.telas ?? []).find((t) => (qr.tipo ? slugTipo(t) === qr.tipo : t.toUpperCase() === qr.referencia));
        if (ref) {
          tela = { referencia: ref, color: null };
          candidatos = todos.filter((r) => r.tela === ref);
        }
      }
      if (tela) {
        candidatos = candidatos.filter((r) => !usados.has(`${r.tipo}-${r.id}`) && !r.enCorte && r.metros !== 0);
        if (!d.telas.includes(tela.referencia)) ponerTelas([...d.telas, tela.referencia]);
        setD((x) => ({ ...x, referencia: x.referencia || tela.referencia }));
        const nombre = tela.color === null ? tela.referencia : nombreTela(tela.referencia, tela.color);
        setElegirRollo(candidatos.length ? { nombre, rollos: candidatos } : null);
        setEscaneo({
          texto: '',
          error: candidatos.length ? '' : `Ese QR es de la tela ${nombre}, no de un rollo, y no hay rollos libres de esa tela en el inventario`,
          ok: candidatos.length ? `Ese QR es de la tela ${nombre}: escoge abajo cuál rollo se usa (o escanea el QR del rollo)` : '',
        });
        return candidatos.length > 0;
      }
    }
    if (!info) {
      setEscaneo({ texto: '', error: `Código incorrecto: "${String(texto).trim()}" no es de ningún rollo del inventario de telas. No se registró nada.`, ok: '' });
      return false;
    }
    if (usados.has(`${info.tipo}-${info.id}`)) {
      setEscaneo({ texto: '', error: `${info.codigo} ya está registrado en esta orden`, ok: '' });
      return false;
    }
    if (info.metros === 0) {
      setEscaneo({ texto: '', error: `${info.codigo} (${nombreTela(info.tela, info.color)}) ya se gastó todo: tiene 0 m`, ok: '' });
      return false;
    }
    if (info.enCorte) {
      setEscaneo({ texto: '', error: `${info.codigo} está en corte en la orden ${info.enCorte}: primero anoten allá cuánto se usó`, ok: '' });
      return false;
    }
    // La tela del rollo pasa a ser tela de la orden (con sus filas en el tendido).
    if (!d.telas.includes(info.tela) && !ponerTelas([...d.telas, info.tela])) {
      setEscaneo({ texto: '', error: '', ok: '' });
      return false;
    }
    setD((x) => {
      let tendidos = x.tendidos;
      let i = tendidos.findIndex((t) => mismaTela(info, t));
      if (i < 0) {
        // Sin fila para esa tela y color: se usa una fila vacía sin tela o se agrega una nueva.
        const fila = { ...tendidoVacio(x.trazos.length), tela: info.tela, color: info.color ?? '' };
        const vacia = tendidos.findIndex((t) => !t.tela && !conDatosTendido(t));
        tendidos = vacia >= 0 ? tendidos.map((t, j) => (j === vacia ? fila : t)) : [...tendidos, fila];
        i = vacia >= 0 ? vacia : tendidos.length - 1;
      }
      const rollos = [...tendidos[i].rollos, { tipo: info.tipo, id: info.id, ...usoVacio }];
      tendidos = tendidos.map((t, j) =>
        j === i ? { ...t, rollos, nuevoRollo: '', errorRollo: '', metros: metrosDeRollos(rollos, t.metros) } : t,
      );
      // El paso 3 (prendas por color y talla) también queda con la tela y el color del rollo.
      return { ...x, referencia: x.referencia || info.tela, tendidos, colores: conFilaDeTela(x.colores, info.tela, info.color ?? '') };
    });
    const metros = info.metros === null || info.metros === undefined ? 'sin metros' : `${formatoNumero(info.metros)} m`;
    setEscaneo({ texto: '', error: '', ok: `${info.codigo} registrado: ${nombreTela(info.tela, info.color)} · ${metros}` });
    setElegirRollo(null);
    return true;
  };
  // Lectura con la cámara: pita (bien o mal) y espera un momento para no leer dos veces el mismo QR.
  const escanearRef = useRef(escanearRollo);
  escanearRef.current = escanearRollo;
  const ultimaLectura = useRef({ texto: '', hora: 0 });
  const onLeerCamara = useCallback((texto) => {
    const ahora = Date.now();
    const previa = ultimaLectura.current;
    if (texto === previa.texto && ahora - previa.hora < 5000) return;
    ultimaLectura.current = { texto, hora: ahora };
    avisar(escanearRef.current(texto));
    setPausaCamara(true);
    setTimeout(() => setPausaCamara(false), 1500);
  }, []);
  // Rollos que se ofrecen para una tela: los de esa tela (si coincide alguno) que no estén ya en el tendido.
  const rollosParaTela = (t) => {
    const libres = (opciones.rollos ?? []).filter((r) => !usados.has(`${r.tipo}-${r.id}`) && !r.enCorte && r.metros !== 0);
    if (!t.tela) return [];
    // Solo los rollos de esa tela exacta (referencia + color).
    return libres.filter((r) => mismaTela(r, t));
  };

  // Lo que se usó de cada rollo: todos los rollos del tendido, con lo que queda según lo anotado.
  const cambiarRollo = (i, k, cambios) =>
    setD((x) => ({
      ...x,
      tendidos: x.tendidos.map((t, j) => (j === i ? { ...t, rollos: t.rollos.map((r, m) => (m === k ? { ...r, ...cambios } : r)) } : t)),
    }));
  const usoRollos = d.tendidos.flatMap((t, i) =>
    t.rollos.map((r, k) => {
      const info = infoRollo(r);
      const tenia = info?.metros ?? null;
      const codigo = info?.codigo ?? String(r.id);
      const uso = calcularUso(tenia, { usados: leerMetros(r.usados), gastoTodo: r.gastoTodo, quedan: leerMetros(r.quedan) }, codigo);
      return { i, k, r, info, tenia, codigo, uso };
    }),
  );
  const sumaUso = (f) => Math.round(usoRollos.reduce((s, x) => s + (f(x) ?? 0), 0) * 100) / 100;
  const totalUso = {
    tenia: sumaUso((x) => x.tenia),
    usados: sumaUso((x) => (x.uso.abierto || x.uso.error ? 0 : x.uso.metrosUsados)),
    quedan: sumaUso((x) => (x.uso.abierto || x.uso.error ? 0 : x.uso.metrosQuedan)),
    sinAnotar: usoRollos.filter((x) => x.uso.abierto).length,
  };

  // En la hoja de una orden de trabajo, la misma prenda en varias telas (la principal y el forro) cuenta una vez.
  const totales = ot ? prendasPorTalla(d.colores) : totalesPorTalla(d.colores);
  // Tallas de la orden: proporción de la ficha, la real y el total de prendas, con lo que se va escribiendo.
  const tallasFicha = ot ? tallasDeFicha(ot) : [];
  const escritasAparte = Object.keys({ ...d.tallasReal, ...d.tallasTotal }).filter(
    (t) => !tallasFicha.some((f) => f.talla === t) && (lleno(d.tallasReal[t]) || lleno(d.tallasTotal[t])),
  );
  const tallasHoja = tallasDeHoja(
    [...tallasFicha, ...escritasAparte.map((talla) => ({ talla, proporcion: '' }))].map((t) => ({
      ...t,
      real: d.tallasReal[t.talla],
      totalReal: d.tallasTotal[t.talla],
    })),
    d.colores,
  );
  const tendidos = d.tendidos.map((t) => ({ ...t, diferenciaReal: diferenciaEscrita(t) }));
  const resumen = resumenTendido(tendidos, d.trazos);
  const columnas = d.trazos.length;
  // Agregar un trazo: una columna más en Trazos y una columna "Capas" más en cada tela del tendido.
  const agregarTrazo = () =>
    setD((x) =>
      x.trazos.length >= MAX_TRAZOS
        ? x
        : { ...x, trazos: [...x.trazos, trazoVacio()], tendidos: x.tendidos.map((t) => ({ ...t, capas: [...t.capas, ''] })) },
    );
  // Quitar un trazo cualquiera: se quita su columna en Trazos y su columna de capas en cada tela.
  const quitarTrazo = (k) => {
    if (columnas <= 1) return;
    const conDatos =
      d.trazos[k].largo || d.trazos[k].espigas || d.tendidos.some((t) => String(t.capas[k] ?? '').trim() !== '');
    if (conDatos && !window.confirm(`¿Quitar el trazo ${k + 1}? Se borran su largo y sus capas en todas las telas.`)) return;
    setD((x) => ({
      ...x,
      trazos: x.trazos.filter((_, j) => j !== k),
      tendidos: x.tendidos.map((t) => ({ ...t, capas: t.capas.filter((_, j) => j !== k) })),
    }));
  };
  const botonQuitarTrazo = (k) =>
    columnas > 1 && (
      <button type="button" className="quitar-trazo" title={`Quitar trazo ${k + 1} y sus capas`} aria-label={`Quitar trazo ${k + 1}`}
        onClick={() => quitarTrazo(k)}>
        ✕
      </button>
    );
  const botonesTrazo = (
    <span style={{ display: 'inline-flex', gap: '.4rem', flexWrap: 'wrap' }}>
      {columnas < MAX_TRAZOS && (
        <button type="button" className="secundario pequeno" onClick={agregarTrazo}>+ Agregar trazo (más capas)</button>
      )}
    </span>
  );

  // El cronómetro es obligatorio: en una orden nueva no se llena nada hasta iniciarlo,
  // y para guardar debe estar parado y con al menos 1 minuto.
  const sinIniciar = !ot && !inicial && !d.cronometroDesde && d.tiempoSegundos === 0;
  const faltaTemporizador = ot
    ? ''
    : d.cronometroDesde
    ? 'Para guardar, primero paren el cronómetro (botón Parar).'
    : d.tiempoSegundos < TIEMPO_MINIMO_CORTE
      ? 'Para guardar, el cronómetro debe tener al menos 1 minuto.'
      : '';
  const cronometro = (
    <Temporizador
      valor={{ tiempoSegundos: d.tiempoSegundos, cronometroDesde: d.cronometroDesde }}
      onCambio={(v) => setD((x) => ({ ...x, ...v }))}
    />
  );

  function enviar(e) {
    e.preventDefault();
    setErrores([]);
    if (faltaTemporizador) {
      setErrores([faltaTemporizador]);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const malUso = usoRollos.filter((x) => x.uso.error).map((x) => x.uso.error);
    if (malUso.length) {
      setErrores(malUso);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    // Con todos los rollos anotados la hoja puede quedar llena: desde ahí ya no se cambia.
    if (usoRollos.length > 0 && totalUso.sinAnotar === 0 && !window.confirm('¿Guardar la hoja de corte? Revisa bien: si ya quedó llena, después no se podrá cambiar ni eliminar.')) return;
    const formData = new FormData();
    // Un largo que llegó de la ficha y no se tendió no cuenta como trazo.
    const tendido = (k) => d.tendidos.some((t) => Number(t.capas[k]) > 0);
    const hayCapas = d.trazos.some((_, k) => tendido(k));
    const trazos = d.trazos.map((t, k) => (hayCapas && t.deFicha && !tendido(k) ? { ...t, largo: '' } : t));
    formData.append('datos', JSON.stringify({ ...d, trazos, tendidos, cortadorIds: d.cortadorIds.filter(Boolean), ordenTrabajoId: ot?.id ?? null }));
    iniciar(async () => {
      const r = await guardar(formData);
      // La hoja nueva de una orden de trabajo vuelve a la orden de trabajo (ahí se finaliza).
      if (r?.ok) router.push(ordenTrabajo ? `/corte/trabajo/${ordenTrabajo.id}#cierre` : `/corte/ordenes/${r.id}`);
      else {
        setErrores(r?.errores ?? ['Ocurrió un error inesperado']);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
  }

  return (
    <form onSubmit={enviar} className="hoja-corte">
      {errores.length > 0 && (
        <div className="alerta error">
          <strong>Revisa lo siguiente:</strong>
          <ul>{errores.map((e, i) => <li key={i}>{e}</li>)}</ul>
        </div>
      )}

      <datalist id="telas-catalogo">
        {opciones.telas.map((t) => <option key={t} value={t} />)}
      </datalist>
      <datalist id="colores-catalogo">
        {opciones.colores.map((c) => <option key={c} value={c} />)}
      </datalist>

      {ot ? (
        /* 1. Hoja de cierre de una orden de trabajo: el tiempo lo cuentan sus subprocesos. */
        <div className="tarjeta tarjeta-cronometro">
          <h2 className="paso">
            <span>1</span> Orden de trabajo OP {ot.op} · Ref. {ot.referencia}
          </h2>
          <p style={{ margin: 0 }}>
            Esta es la hoja de cierre de la orden de trabajo. El <strong>tiempo</strong> y el <strong>personal</strong> salen
            solos de sus subprocesos.
            {ordenTrabajo && (
              <> Hasta ahora: <strong>{formatoDuracion(ordenTrabajo.tiempoSegundos)}</strong>
                {ordenTrabajo.personas?.length > 0 && <> · {ordenTrabajo.personas.map((p) => p.nombre).join(', ')}</>}.</>
            )}
          </p>
          <p className="nota">
            La hoja llega con lo que ya trae la orden (OP, telas, descripción y los rollos escaneados en Extendido). Completa lo que
            falta y anota cuántos metros se usaron de cada rollo: eso se descuenta del inventario.{' '}
            <a href={`/corte/trabajo/${ot.id}`}>Ver la orden de trabajo</a>
          </p>
          {rollosTraidos > 0 && (
            <div className="alerta ok" role="status" style={{ margin: '.6rem 0 0' }}>
              {rollosTraidos === 1 ? 'Se trajo 1 rollo escaneado' : `Se trajeron ${rollosTraidos} rollos escaneados`} en Extendido al tendido.
              Anota abajo, en «¿Cuánto se usó de cada rollo?», los metros que se usaron.
            </div>
          )}
        </div>
      ) : (
      <>
      {/* 1. Cronómetro: obligatorio y lo primero que se hace. Mide cuánto se demora el corte. */}
      <div className={`tarjeta tarjeta-cronometro${sinIniciar ? ' sin-iniciar' : ''}`}>
        <h2 className="paso">
          <span>1</span> Cronómetro del corte <small className="etiqueta-obligatorio">Obligatorio</small>
        </h2>
        {cronometro}
        <p className="nota">
          {sinIniciar
            ? 'Presiona Iniciar al empezar a cortar. Hasta entonces el resto de la orden está bloqueado.'
            : d.cronometroDesde
              ? 'Corriendo. Al terminar el corte presiona Parar: sin pararlo no se puede guardar la orden.'
              : 'En pausa. Si siguen cortando, presiona Continuar.'}
        </p>
      </div>
      </>
      )}

      {/* Todo lo demás queda bloqueado hasta que inicien el cronómetro. */}
      <fieldset className="orden-bloqueable" disabled={sinIniciar}>
      {/* 2. Encabezado */}
      <div className="tarjeta">
        <h2 className="paso"><span>2</span> Datos de la orden</h2>
        <div className="rejilla">
          <div className="campo">
            <label htmlFor="fecha">Fecha de la orden de corte *</label>
            <input id="fecha" type="date" value={d.fecha} onChange={(e) => cambiar('fecha', e.target.value)} required />
          </div>
          <div className="campo">
            <label htmlFor="referencia">Referencia *</label>
            {/* La referencia es la de la tela (su nombre en mayúscula, ej. JACQUARD), como en el resto de la app. */}
            <Buscador
              id="referencia"
              valor={d.referencia}
              required
              placeholder="Escribe o escoge la referencia…"
              opciones={[...new Set([...(d.referencia ? [d.referencia] : []), ...opciones.telas])]
                .sort((a, b) => a.localeCompare(b))
                .map((ref) => ({ valor: ref, texto: ref }))}
              alEscoger={(ref) => {
                // La referencia (para el ID de la orden) también queda como tela de la orden.
                if (ref && !d.telas.includes(ref) && !ponerTelas([ref, ...d.telas])) return;
                referenciaAMano.current = true;
                setD((x) => ({ ...x, referencia: ref }));
              }}
            />
            {!inicial && d.referencia && telasOt.some((f) => telaDeFicha(f)?.referencia === d.referencia) && (
              <div className="nota">Llegó de la ficha técnica.</div>
            )}
          </div>
          <div className="campo">
            {/* La OP la asigna el sistema al guardar (número consecutivo). */}
            <label>OP (orden de producción)</label>
            <div className="id-orden-corte">{d.op || 'Se asigna al guardar'}</div>
            <div className="nota">{ot ? 'La de la orden de trabajo.' : 'La da el sistema.'}</div>
          </div>
          <div className="campo">
            {/* La OP + la referencia forman el ID único de la orden de corte (no se puede repetir). */}
            <label>ID de la orden</label>
            <div className="id-orden-corte">
              {d.referencia ? codigoOrdenCorte(d.op || 'OP', d.referencia) : '—'}
            </div>
            <div className="nota">OP + referencia. No se puede repetir.</div>
          </div>
          {inicial?.creadoEn && (
            <div className="campo">
              <label>Creada</label>
              <div className="id-orden-corte">{formatoFechaHora(inicial.creadoEn)}</div>
              {inicial.creadoPor && <div className="nota">por {inicial.creadoPor}</div>}
            </div>
          )}
          <div className="campo" style={{ gridColumn: 'span 2' }}>
            <label htmlFor="agregarTela">Telas de la orden *</label>
            <div className="telas-orden">
              {d.telas.map((t) => (
                <span key={t} className="chip-tela">
                  {t}
                  <span className="nota"> ({coloresDe(t).filter(Boolean).join(', ') || 'sin color'})</span>
                  {sinStockRef(t) && !conRollosEnHoja(t) && <span className="aviso-stock">⚠ No hay stock en bodega</span>}
                  <button type="button" className="quitar-trazo" aria-label={`Quitar la tela ${t}`}
                    onClick={() => ponerTelas(d.telas.filter((x) => x !== t))}>✕</button>
                </span>
              ))}
              <Buscador
                id="agregarTela"
                siempreVacio
                placeholder={d.telas.length ? '+ Agregar otra tela (escribe el nombre)' : 'Escribe o escoge una tela…'}
                opciones={opciones.telas.filter((t) => !d.telas.includes(t)).map((t) => ({ valor: t, texto: t, nota: sinStockRef(t) ? 'No hay stock en bodega' : '' }))}
                alEscoger={(t) => ponerTelas([...d.telas, t])}
              />
            </div>
            <div className="nota">Una o más telas. En las prendas y en el tendido solo se escogen estas telas y sus colores.</div>
          </div>

          <div className="campo">
            <label htmlFor="descripcion">Descripción</label>
            <input id="descripcion" value={d.descripcion} maxLength={300} placeholder="Ej.: Conjunto falda larga + crop top"
              onChange={(e) => cambiar('descripcion', e.target.value)} />
          </div>
        </div>
        {telasOt.length > 0 && (
          <div className="telas-ficha">
            <h3>Telas de la ficha técnica</h3>
            <div className="tabla-hoja">
              <table>
                <thead>
                  <tr>
                    <th>En la ficha</th>
                    <th>En el inventario</th>
                    <th>Ancho</th>
                    <th>Largo de trazo</th>
                    <th>Promedio teórico</th>
                  </tr>
                </thead>
                <tbody>
                  {telasOt.map((t, i) => {
                    const suya = telaDeFicha(t);
                    return (
                      <tr key={i}>
                        <td><strong>{nombreTela(t.tela, t.color)}</strong></td>
                        <td>
                          {t.sigue ? (
                            <span className="nota">Es parte del nombre de la de arriba</span>
                          ) : suya ? (
                            <>
                              {nombreTela(suya.referencia, suya.color)}
                              {!d.telas.includes(suya.referencia) && <div className="nota">No está en esta hoja</div>}
                            </>
                          ) : t.opciones.length ? (
                            <>
                              <span className="texto-aviso">¿Cuál es? Toca la que se usa:</span>
                              <div className="opciones-tela">
                                {t.opciones.map((o) => (
                                  <button key={o.referencia} type="button" className="secundario pequeno"
                                    onClick={() => setD((x) => conTelasDeFicha(x, [o], x.tendidos.flatMap((f) => f.rollos)))}>
                                    {nombreTela(o.referencia, o.color)}
                                    {sinStockColor(o.referencia, o.color) && <small>No hay stock en bodega</small>}
                                  </button>
                                ))}
                              </div>
                            </>
                          ) : (
                            <>
                              <span className="texto-aviso">No está con ese nombre</span>
                              <div className="nota">Si es una tela del inventario, agrégala arriba en «Telas de la orden».</div>
                            </>
                          )}
                        </td>
                        <td>{t.ancho || '—'}</td>
                        <td>{t.largoTrazo || '—'}</td>
                        <td>{t.promedioTeorico || '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {/* Ingreso de la tela por QR: el rollo del inventario se registra con su tela, color y metros. */}
        <div className="escaneo-orden">
          <div className="campo" style={{ maxWidth: '22rem' }}>
            <label htmlFor="escanearRollo">Escanear rollo (QR del inventario de telas)</label>
            <input
              id="escanearRollo"
              value={escaneo.texto}
              maxLength={40}
              autoComplete="off"
              placeholder="Escanea o escribe el ID, ej. R-00012"
              onChange={(e) => setEscaneo({ texto: e.target.value, error: '', ok: escaneo.ok })}
              onKeyDown={(e) => {
                // La pistola manda Enter al final: registra el rollo sin enviar el formulario.
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (e.currentTarget.value.trim()) avisar(escanearRollo(e.currentTarget.value));
                }
              }}
            />
            <button type="button" className={`boton-escanear ${camaraAbierta ? 'secundario' : ''}`} style={{ marginTop: '.4rem' }}
              onClick={() => setCamaraAbierta((c) => !c)}>
              {camaraAbierta ? 'Cerrar cámara' : '📷 Escanear con la cámara'}
            </button>
            {camaraAbierta && <Camara onLeer={onLeerCamara} pausado={pausaCamara} />}
            {escaneo.error && <div className="texto-error">{escaneo.error}</div>}
            {!escaneo.error && escaneo.ok && <div className="nota">✓ {escaneo.ok}</div>}
            {elegirRollo && (
              <div className="elegir-color" style={{ marginTop: '.5rem' }}>
                <p>Rollos de {elegirRollo.nombre} en el inventario:</p>
                <div className="opciones-color">
                  {elegirRollo.rollos
                    .filter((r) => !usados.has(`${r.tipo}-${r.id}`))
                    .map((r) => (
                      <button key={`${r.tipo}-${r.id}`} type="button" className="secundario" onClick={() => escanearRollo(r.codigo)}>
                        {r.codigo}
                        {r.metros !== null && r.metros !== undefined ? ` · ${formatoNumero(r.metros)} m` : ''}
                        {r.pedido ? ` · OC ${r.pedido}` : ''}
                      </button>
                    ))}
                  <button type="button" className="quitar-trazo" aria-label="Cerrar" onClick={() => setElegirRollo(null)}>✕</button>
                </div>
              </div>
            )}
          </div>
          {usoRollos.length > 0 ? (
            <div className="tabla-hoja">
              <table>
                <thead>
                  <tr>
                    <th>Rollo</th>
                    <th>Tela</th>
                    <th>Color</th>
                    <th className="num">Metros que tiene</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {usoRollos.map(({ i, k, r, info, tenia, codigo }) => (
                    <tr key={`${r.tipo}-${r.id}`}>
                      <td>
                        <strong className="codigo-rollo">{codigo}</strong>
                        <div className="nota">{info?.pedido ? `OC ${info.pedido} · ${info.numero} de ${info.total}` : 'sin OC'}</div>
                      </td>
                      <td>{info?.tela ?? '—'}</td>
                      <td>{info?.color || 'sin color'}</td>
                      <td className="num">{tenia === null ? <span className="nota">sin metros</span> : `${formatoNumero(tenia)} m`}</td>
                      <td>
                        <button type="button" className="quitar-trazo" aria-label={`Quitar rollo ${codigo}`} onClick={() => quitarRollo(i, k)}>✕</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th colSpan={3}>{usoRollos.length} rollo{usoRollos.length === 1 ? '' : 's'}</th>
                    <th className="num">{formatoNumero(totalUso.tenia)} m</th>
                    <th></th>
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : (
            <p className="nota">Aún no hay rollos. Al escanear, la tela del rollo se agrega a la orden y el rollo pasa al tendido.</p>
          )}
          <p className="nota">
            Al terminar el corte, en <strong>¿Cuánto se usó de cada rollo?</strong> (abajo) anota los metros cortados o marca
            <strong> Se gastó todo</strong>: eso se descuenta del inventario.
          </p>
        </div>
        {ot ? (
          <p className="nota">
            <strong>Personal:</strong> quienes trabajaron en los subprocesos de la orden de trabajo (se anotan solos).
          </p>
        ) : (
        <div className="cortadores-orden">
          <div className="campo" style={{ maxWidth: '12rem' }}>
            <label htmlFor="numCortadores">¿Cuántos cortadores?</label>
            <input
              id="numCortadores"
              type="number"
              min="0"
              max={Math.max(1, opciones.cortadores.length)}
              step="1"
              value={d.cortadorIds.length}
              onChange={(e) => {
                const n = Math.max(0, Math.min(Number(e.target.value) || 0, opciones.cortadores.length));
                // Se agregan o quitan listas, conservando los ya escogidos.
                cambiar('cortadorIds', Array.from({ length: n }, (_, k) => d.cortadorIds[k] ?? ''));
              }}
            />
            {opciones.cortadores.length === 0 && (
              <div className="nota">No hay cortadores activos. Regístralos en Corte → Cortadores.</div>
            )}
          </div>
          {d.cortadorIds.map((valor, k) => (
            <div className="campo" key={k}>
              <label htmlFor={`cortador-${k}`}>Cortador {k + 1} *</label>
              <select
                id={`cortador-${k}`}
                required
                value={valor}
                onChange={(e) => cambiar('cortadorIds', d.cortadorIds.map((x, j) => (j === k ? Number(e.target.value) || '' : x)))}
              >
                <option value="">Selecciona…</option>
                {opciones.cortadores
                  // No se puede escoger el mismo cortador dos veces.
                  .filter((c) => c.id === valor || !d.cortadorIds.includes(c.id))
                  .map((c) => (
                    <option key={c.id} value={c.id}>{c.nombre} · {c.cargo}</option>
                  ))}
              </select>
            </div>
          ))}
        </div>
        )}
        <div className="nota-hoja">
          <strong>Nota:</strong> si los lotes de la tela son diferentes, pedir autorización para cortar.
          <label className="check-linea">
            <input type="checkbox" checked={d.lotesDiferentes} onChange={(e) => cambiar('lotesDiferentes', e.target.checked)} />
            Los lotes de la tela son diferentes
          </label>
          {d.lotesDiferentes && (
            <div className="campo" style={{ maxWidth: '22rem', marginTop: '.4rem' }}>
              <label htmlFor="autorizadoPor">Autorizado por (firma) *</label>
              <input id="autorizadoPor" value={d.autorizadoPor} maxLength={120} required placeholder="Nombre de quien autoriza"
                onChange={(e) => cambiar('autorizadoPor', e.target.value)} />
            </div>
          )}
        </div>
      </div>

      {/* 2. Prendas por color y talla */}
      <div className="tarjeta">
        <h2 className="paso"><span>3</span> Prendas a cortar por tela y talla</h2>
        <p className="nota" style={{ marginTop: 0 }}>
          Una fila por cada <strong>tela y color</strong>, no por rollo: si la tela tiene varios rollos con su QR, se anota una sola vez.
        </p>
        <div className="tabla-hoja">
          <table>
            <thead>
              <tr>
                <th>Tela</th>
                <th>Color</th>
                {TALLAS_CORTE.map((t) => <th key={t} className="num">{t}</th>)}
                <th className="num">Total</th>
                <th>Observaciones</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {d.colores.map((c, i) => (
                <tr key={i}>
                  <td>
                    <select className="celda-select" value={c.tela} aria-label={`Tela de la fila ${i + 1}`} disabled={!d.telas.length}
                      onChange={(e) => {
                        // Al cambiar la tela, el color se reinicia (si la tela tiene un solo color, se pone solo).
                        const cols = coloresDe(e.target.value);
                        cambiarFila('colores', i, { tela: e.target.value, color: cols.length === 1 ? cols[0] : '' });
                      }}>
                      <option value="">{d.telas.length ? 'Tela…' : 'Escoge las telas arriba'}</option>
                      {d.telas.map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </td>
                  <td>
                    {/* Solo los colores guardados para esa tela en Telas. */}
                    <Buscador className="celda-select" valor={c.color} aria-label={`Color de la fila ${i + 1}`} disabled={!c.tela}
                      placeholder={c.tela ? 'Color…' : '—'} vacio="Esa tela no tiene ese color"
                      opciones={[...new Set([...coloresDe(c.tela), ...(c.color ? [c.color] : [])])].map((col) => ({
                        valor: col,
                        texto: col || '(sin color)',
                        nota: sinStockColor(c.tela, col) ? 'No hay stock en bodega' : '',
                      }))}
                      alEscoger={(color) => cambiarFila('colores', i, { color })} />
                    {c.tela && c.color && !codigosDe(c).length && sinStockColor(c.tela, c.color) && !conRollosEnHoja(c.tela) && (
                      <span className="aviso-stock">⚠ No hay stock en bodega</span>
                    )}
                    {codigosDe(c).length > 0 && (
                      <div className="nota">{codigosDe(c).length === 1 ? 'Rollo' : `${codigosDe(c).length} rollos:`} {codigosDe(c).join(', ')}</div>
                    )}
                  </td>
                  {TALLAS_CORTE.map((t) => (
                    <td key={t}>
                      <CampoNumero entero className="celda-num" min="0" value={c.tallas[t] ?? ''}
                        aria-label={`Talla ${t} del color ${i + 1}`}
                        alCambiar={(v) => cambiarFila('colores', i, { tallas: { ...c.tallas, [t]: v } })} />
                    </td>
                  ))}
                  <td className="num"><strong>{formatoNumero(totalColor(c.tallas))}</strong></td>
                  <td>
                    <input className="celda-texto ancha" value={c.observacion} maxLength={300} aria-label={`Observaciones del color ${i + 1}`}
                      onChange={(e) => cambiarFila('colores', i, { observacion: e.target.value })} />
                  </td>
                  <td>
                    <button type="button" className="peligro pequeno" title="Quitar color" onClick={() => quitarFila('colores', i)}>✕</button>
                  </td>
                </tr>
              ))}
            </tbody>
            {d.colores.length > 1 && (
              <tfoot>
                <tr>
                  <th colSpan={2}>
                    {ot ? 'Total de prendas' : 'Total'}
                    {ot && new Set(d.colores.filter((c) => !sinTallas(c)).map((c) => c.tela)).size > 1 && (
                      <div className="nota">La misma prenda en varias telas se cuenta una vez</div>
                    )}
                  </th>
                  {TALLAS_CORTE.map((t) => <th key={t} className="num">{totales.porTalla[t] || ''}</th>)}
                  <th className="num">{formatoNumero(totales.total)}</th>
                  <th colSpan={2}></th>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <button type="button" className="secundario pequeno" onClick={() => cambiar('colores', [...d.colores, colorVacio(d.telas.length === 1 ? d.telas[0] : '')])}>
          + Agregar color
        </button>
        {!ot && <span className="nota" style={{ marginLeft: '.75rem' }}>Total de prendas: <strong>{formatoNumero(totales.total)}</strong></span>}

        {/* Lo real de cada talla: lo escribe el encargado de cortes y pasa solo a la ficha técnica. */}
        {ot && (
          <>
            <h3 style={{ marginBottom: '.3rem' }}>Proporción y total de prendas por talla</h3>
            <p className="nota" style={{ marginTop: 0 }}>
              Si <strong>no escribes</strong> nada es porque salió lo que está en gris: la proporción de la ficha y su total. Escribe solo lo que
              salió distinto; queda en la ficha de la OP {ot.op}.
            </p>
            <div className="tabla-hoja">
              <table className="tabla-tallas">
                <thead>
                  <tr>
                    <th>Tallas</th>
                    {tallasHoja.filas.map((t) => <th key={t.talla} className="num">{t.talla}</th>)}
                    <th className="num">Total</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th>Proporción</th>
                    {tallasHoja.filas.map((t) => <td key={t.talla} className="num">{t.proporcion || '—'}</td>)}
                    <td></td>
                  </tr>
                  <tr>
                    <th>Proporción real</th>
                    {tallasHoja.filas.map((t) => (
                      <td key={t.talla}>
                        <input className="celda-num con-cuenta" maxLength={20} inputMode="text" autoComplete="off" value={d.tallasReal[t.talla] ?? ''}
                          placeholder={t.proporcion}
                          aria-label={`Proporción real de la talla ${t.talla}`}
                          onChange={(e) => cambiar('tallasReal', { ...d.tallasReal, [t.talla]: e.target.value })} />
                      </td>
                    ))}
                    <td></td>
                  </tr>
                  <tr>
                    <th>Total de prendas</th>
                    {tallasHoja.filas.map((t) => (
                      <td key={t.talla}>
                        <CampoNumero entero className="celda-num con-cuenta" min="0" value={d.tallasTotal[t.talla] ?? ''}
                          placeholder={t.sugerido === null ? '' : escribirNumero(t.sugerido)}
                          aria-label={`Total de prendas de la talla ${t.talla}`}
                          alCambiar={(v) => cambiar('tallasTotal', { ...d.tallasTotal, [t.talla]: v })} />
                      </td>
                    ))}
                    <td className="num"><strong>{tallasHoja.total === null ? '—' : formatoNumero(tallasHoja.total)}</strong></td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="nota">
              {tallasHoja.origen === 'PRENDAS'
                ? 'El total en gris es el de la tabla de arriba (prendas por tela y talla).'
                : tallasHoja.origen === 'PROPORCION'
                  ? 'El total en gris es el de la proporción.'
                  : tallasHoja.filas.some((t) => t.total === null) && 'La proporción de esta ficha no dice cuántas prendas son (1/2, 1, 2…): escribe el total de cada talla, o llena la tabla de arriba.'}
            </p>
          </>
        )}
      </div>

      {/* 3. Trazos */}
      <div className="tarjeta">
        <h2 className="paso"><span>4</span> Trazos</h2>
        <p className="nota" style={{ marginTop: 0 }}>
          Cada trazo es una columna &quot;CAPAS&quot; de la hoja. Escribe su <strong>largo en metros</strong>. Con la{' '}
          <strong>✕</strong> de cada trazo lo quitas junto con sus capas.
        </p>
        <div className="tabla-hoja">
          <table>
            <thead>
              <tr>
                <th></th>
                {Array.from({ length: columnas }, (_, k) => (
                  <th key={k} className="num">Trazo {k + 1} {botonQuitarTrazo(k)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th>Trazo (m)</th>
                {Array.from({ length: columnas }, (_, k) => (
                  <td key={k}>
                    <CampoNumero className="celda-num" min="0.01" value={d.trazos[k].largo}
                      aria-label={`Largo del trazo ${k + 1} en metros`} placeholder="m"
                      alCambiar={(v) => cambiarFila('trazos', k, { largo: v, deFicha: false })} />
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        {d.trazos.some((t) => t.deFicha) && (
          <p className="nota">
            De la ficha técnica: {largosDeFicha(ot).map((x) => `${escribirNumero(x.largo)} m (${x.telas.join(', ')})`).join(' · ')}. Cámbialo si el trazo quedó distinto.
          </p>
        )}
        {botonesTrazo}
      </div>

      {/* 4. Tendido */}
      <div className="tarjeta">
        <h2 className="paso"><span>5</span> Tendido de la tela</h2>
        <p className="nota" style={{ marginTop: 0 }}>
          Una fila por cada tela: primero escoge la <strong>tela</strong> (solo salen las telas de la orden); luego en <strong>Rollos</strong> agrega uno
          por uno sus rollos (escribe o escanea el QR, ej. R-00012) y sus metros <strong>se van sumando</strong> solos en Metros; después
          llena el resto (color, capas de cada trazo, retazo y, si hubo, sesgos). Abajo anotas <strong>cuánto se usó de cada rollo</strong>.
          <strong> Metros extendidos</strong> (capas × largo del trazo) y <strong>sobrante/faltante</strong> (extendidos + retazo + sesgos − metros)
          se calculan solos y salen en gris; si lo real fue distinto, <strong>escríbelo encima</strong>.
        </p>
        <div className="tabla-hoja tabla-tendido">
          <table>
            <thead>
              <tr>
                <th>Tela</th>
                <th>Rollos</th>
                <th>Color</th>
                <th className="num">Metros</th>
                {Array.from({ length: columnas }, (_, k) => (
                  <th key={k} className="num">
                    Capas T{k + 1}
                    {d.trazos[k].largo && <div className="nota">{escribirNumero(d.trazos[k].largo)} m</div>}
                  </th>
                ))}
                <th className="num">Retazo</th>
                <th className="num">Sesgos<div className="nota">opcional</div></th>
                <th className="num">Total mts extendidos</th>
                <th className="num">Sobrantes / faltantes</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {tendidos.map((t, i) => {
                const dif = sobranteFaltante(t, d.trazos);
                // Lo que da la cuenta, para mostrarlo en gris mientras no lo escriban a mano.
                const cuenta = lleno(t.metros) ? diferenciaCalculada(t, d.trazos) : null;
                const extendidos = metrosExtendidos(t.capas, d.trazos);
                const conRollos = t.rollos.length > 0;
                const sugeridos = rollosParaTela(t);
                return (
                  <tr key={i}>
                    <td>
                      <Buscador
                        className="celda-select"
                        valor={t.tela ? `${t.tela}|${t.color}` : ''}
                        disabled={!d.telas.length}
                        aria-label={`Tela ${i + 1}`}
                        placeholder={d.telas.length ? 'Escribe o escoge…' : 'Escoge las telas arriba'}
                        opciones={[
                          ...telasDeOrden,
                          // La tela que ya tenía la fila (orden vieja), aunque no esté en la lista.
                          ...(t.tela && !telasDeOrden.some((x) => x.referencia === t.tela && x.color === t.color)
                            ? [{ referencia: t.tela, color: t.color }]
                            : []),
                        ].map((x) => ({
                          valor: `${x.referencia}|${x.color}`,
                          texto: nombreTela(x.referencia, x.color),
                          nota: sinStockColor(x.referencia, x.color) ? 'No hay stock en bodega' : '',
                        }))}
                        alEscoger={(valor) => {
                          // Tela = referencia + color. Si se cambia, se quitan los rollos que eran de otra tela.
                          const [tela = '', color = ''] = valor.split('|');
                          const rollos = t.rollos.filter((x) => {
                            const info = infoRollo(x);
                            return info && mismaTela(info, { tela, color });
                          });
                          cambiarFila('tendidos', i, {
                            tela,
                            color,
                            rollos,
                            errorRollo: rollos.length < t.rollos.length ? 'Se quitaron los rollos de la otra tela' : '',
                            metros: rollos.length ? metrosDeRollos(rollos, t.metros) : rollos.length < t.rollos.length ? '' : t.metros,
                          });
                        }}
                      />
                      {t.tela && !t.rollos.length && sinStockColor(t.tela, t.color) && (
                        <span className="aviso-stock">⚠ No hay stock en bodega</span>
                      )}
                    </td>
                    <td className="celda-rollos">
                      {t.rollos.map((r, k) => {
                        const info = infoRollo(r);
                        const otras = (info?.usadoEn ?? []).filter((o) => o.id !== inicial?.id);
                        return (
                          <div
                            key={`${r.tipo}-${r.id}`}
                            className="rollo-tendido"
                            title={`Doble clic para ver la información${otras.length ? ` · Ya se usó en OP ${otras.map((o) => o.op).join(', ')}` : ''}`}
                            onDoubleClick={() => info && setVerRollo(info)}
                          >
                            <span>
                              <strong>{info?.codigo ?? r.id}</strong>
                              {info?.pedido ? ` · ${info.numero}/${info.total}` : info ? ' · sin OC' : ''}
                              {info?.metros !== null && info?.metros !== undefined && ` · ${formatoNumero(info.metros)} m`}
                              {otras.length > 0 && <span className="texto-error"> ⚠</span>}
                            </span>
                            <button type="button" className="quitar-trazo" aria-label={`Quitar rollo ${info?.codigo ?? r.id}`} onClick={() => quitarRollo(i, k)}>✕</button>
                          </div>
                        );
                      })}
                      <input
                        className="celda-texto agregar-rollo"
                        value={t.nuevoRollo}
                        disabled={!t.tela.trim()}
                        title={t.tela.trim() ? '' : 'Primero escoge la tela (referencia)'}
                        list={`rollos-tela-${i}`}
                        maxLength={40}
                        placeholder={t.tela.trim() ? '+ ID rollo' : 'Escoge la tela primero'}
                        aria-label={`Agregar rollo a la tela ${i + 1}`}
                        onChange={(e) => {
                          // Si lo escogido de la lista (o pegado) ya es un rollo del inventario, se agrega de una.
                          // Lo que llega letra por letra (teclado o pistola) espera al Enter: si no, con la
                          // pistola "R-0002" se agregaría antes de que llegue el resto de "R-00029".
                          const leido = e.nativeEvent?.inputType === 'insertText' ? null : leerCodigoRollo(e.target.value);
                          if (leido && rollosPorClave.has(`${leido.tipo}-${leido.id}`)) agregarRollo(i, e.target.value);
                          else cambiarFila('tendidos', i, { nuevoRollo: e.target.value, errorRollo: '' });
                        }}
                        onKeyDown={(e) => {
                          // Enter (o la pistola, que manda Enter al final) agrega el rollo sin enviar el formulario.
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            if (e.currentTarget.value.trim()) avisar(agregarRollo(i, e.currentTarget.value));
                          }
                        }}
                      />
                      <datalist id={`rollos-tela-${i}`}>
                        {sugeridos.map((r) => (
                          <option key={`${r.tipo}-${r.id}`} value={r.codigo}>
                            {[r.tela, r.color].filter(Boolean).join(' · ')}
                            {r.metros !== null ? ` · ${r.metros} m` : ''}
                            {r.pedido ? ` · OC ${r.pedido} (${r.numero} de ${r.total})` : ' · sin OC'}
                            {r.usadoEn.length ? ' · ya usado' : ''}
                          </option>
                        ))}
                      </datalist>
                      {t.errorRollo && <div className="nota texto-error">{t.errorRollo}</div>}
                    </td>
                    <td>
                      <input className="celda-texto" value={t.color || '—'} readOnly tabIndex={-1} aria-label={`Color de la tela ${i + 1}`}
                        title="Sale de la tela escogida" />
                    </td>
                    <td>
                      <CampoNumero className="celda-num ancha" min="0" value={t.metros}
                        readOnly={conRollos && metrosDeRollos(t.rollos, null) !== null}
                        title={conRollos ? 'Suma de los metros de sus rollos' : ''}
                        aria-label={`Metros de la tela ${i + 1}`} alCambiar={(v) => cambiarFila('tendidos', i, { metros: v })} />
                      {conRollos && (
                        <div className="nota">suma de {t.rollos.length} rollo{t.rollos.length === 1 ? '' : 's'}</div>
                      )}
                    </td>
                    {Array.from({ length: columnas }, (_, k) => (
                      <td key={k}>
                        <CampoNumero entero className="celda-num" min="0" value={t.capas[k]}
                          aria-label={`Capas en el trazo ${k + 1} de la tela ${i + 1}`}
                          alCambiar={(v) => cambiarFila('tendidos', i, { capas: t.capas.map((c, j) => (j === k ? v : c)) })} />
                      </td>
                    ))}
                    <td>
                      <CampoNumero className="celda-num" min="0" value={t.retazo}
                        aria-label={`Retazo de la tela ${i + 1}`} alCambiar={(v) => cambiarFila('tendidos', i, { retazo: v })} />
                    </td>
                    <td>
                      <CampoNumero className="celda-num" min="0" value={t.sesgo ?? ''}
                        aria-label={`Sesgos de la tela ${i + 1} (opcional)`} alCambiar={(v) => cambiarFila('tendidos', i, { sesgo: v })} />
                    </td>
                    <td>
                      <CampoNumero className="celda-num ancha con-cuenta" min="0" value={t.extendidosReal} placeholder={escribirNumero(extendidos)}
                        aria-label={`Metros extendidos reales de la tela ${i + 1}`}
                        alCambiar={(v) => cambiarFila('tendidos', i, { extendidosReal: v })} />
                      <div className="nota">{lleno(t.extendidosReal) ? `a mano · la cuenta da ${formatoNumero(extendidos)}` : 'calculado'}</div>
                    </td>
                    <td className="celda-diferencia">
                      {/* Escribir en una borra la otra: o sobró o faltó. */}
                      <label>
                        Sobran
                        <CampoNumero className="celda-num con-cuenta" min="0" value={t.sobranReal}
                          placeholder={t.diferenciaReal === null && cuenta < 0 ? escribirNumero(-cuenta) : ''}
                          aria-label={`Metros que sobran de la tela ${i + 1}`}
                          alCambiar={(v) => cambiarFila('tendidos', i, { sobranReal: v, faltanReal: '' })} />
                      </label>
                      <label className="texto-error">
                        Faltan
                        <CampoNumero className="celda-num con-cuenta" min="0" value={t.faltanReal}
                          placeholder={t.diferenciaReal === null && cuenta > 0 ? escribirNumero(cuenta) : ''}
                          aria-label={`Metros que faltan de la tela ${i + 1}`}
                          alCambiar={(v) => cambiarFila('tendidos', i, { faltanReal: v, sobranReal: '' })} />
                      </label>
                      {t.diferenciaReal !== null ? (
                        <div className="nota">a mano{cuenta === null ? '' : ` · la cuenta da: ${textoDiferencia(cuenta, formatoNumero).toLowerCase()}`}</div>
                      ) : (
                        dif !== null && <div className="nota">{dif === 0 ? 'Exacto' : 'calculado'}</div>
                      )}
                    </td>
                    <td>
                      <button type="button" className="peligro pequeno" title="Quitar tela" onClick={() => quitarFila('tendidos', i)}>✕</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {d.tendidos.length > 0 && (
              <tfoot>
                <tr>
                  <th colSpan={3}>
                    Total
                    {d.tendidos.some((t) => t.rollos.length) && (
                      <span className="nota"> ({d.tendidos.reduce((s, t) => s + t.rollos.length, 0)} rollos)</span>
                    )}
                  </th>
                  <th className="num">{formatoNumero(resumen.metros)}</th>
                  <th colSpan={columnas}></th>
                  <th className="num">{formatoNumero(resumen.retazo)}</th>
                  <th className="num">{resumen.sesgo ? formatoNumero(resumen.sesgo) : ''}</th>
                  <th className="num">{formatoNumero(resumen.extendidos)}</th>
                  <th className={`num ${resumen.diferencia > 0 ? 'texto-error' : ''}`}>
                    {formatoNumero(resumen.diferencia)}
                    <div className="nota">{textoDiferencia(resumen.diferencia, formatoNumero)}</div>
                  </th>
                  <th></th>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <button type="button" className="secundario pequeno" onClick={() => {
            const unica = telasDeOrden.length === 1 ? telasDeOrden[0] : null;
            cambiar('tendidos', [...d.tendidos, { ...tendidoVacio(columnas), tela: unica?.referencia ?? '', color: unica?.color ?? '' }]);
          }}>
          + Agregar tela
        </button>

        {usoRollos.length > 0 && (
          <div className="uso-rollos" id="uso-rollos">
            <h3>¿Cuánto se usó de cada rollo?</h3>
            <p className="nota" style={{ marginTop: 0 }}>
              Escribe los metros que se usaron de cada rollo, o marca <strong>Se gastó todo</strong>. Al guardar, lo que sobró vuelve a
              bodega con el mismo QR. Si lo dejas en blanco, el rollo queda <strong>en corte</strong> hasta que lo anotes.
            </p>
            <div className="tabla-hoja">
              <table>
                <thead>
                  <tr>
                    <th>Rollo</th>
                    <th>Tela</th>
                    <th className="num">Tenía</th>
                    <th className="num">Se usó</th>
                    <th>Se gastó todo</th>
                    <th>Queda</th>
                  </tr>
                </thead>
                <tbody>
                  {usoRollos.map(({ i, k, r, info, tenia, codigo, uso }) => {
                    const sinMetros = tenia === null;
                    return (
                      <tr key={`${r.tipo}-${r.id}`}>
                        <td>
                          <strong className="codigo-rollo">{codigo}</strong>
                          <div className="nota">{info?.pedido ? `OC ${info.pedido} · ${info.numero} de ${info.total}` : 'sin OC'}</div>
                        </td>
                        <td>{info ? nombreTela(info.tela, info.color) : '—'}</td>
                        <td className="num">{sinMetros ? <span className="nota">sin metros</span> : `${formatoNumero(tenia)} m`}</td>
                        <td>
                          {info?.bloqueado ? (
                            <span className="nota">Ya se usó después en la orden {info.bloqueado}; no se puede cambiar.</span>
                          ) : (
                            <label className="uso-metros">
                              <CampoNumero
                                className="celda-num ancha"
                                min="0"
                                disabled={r.gastoTodo}
                                value={r.gastoTodo ? '' : sinMetros ? r.quedan : r.usados}
                                placeholder={sinMetros ? 'quedaron' : 'm'}
                                aria-label={sinMetros ? `Metros que quedaron del rollo ${codigo}` : `Metros que se usaron del rollo ${codigo}`}
                                alCambiar={(v) => cambiarRollo(i, k, sinMetros ? { quedan: v } : { usados: v })}
                              />
                              {sinMetros && <span className="nota">quedaron</span>}
                            </label>
                          )}
                        </td>
                        <td>
                          <label className="check-linea">
                            <input
                              type="checkbox"
                              checked={r.gastoTodo}
                              disabled={Boolean(info?.bloqueado)}
                              aria-label={`Se gastó todo el rollo ${codigo}`}
                              onChange={(e) => cambiarRollo(i, k, { gastoTodo: e.target.checked })}
                            />
                            Todo
                          </label>
                        </td>
                        <td>
                          {uso.error ? (
                            <span className="texto-error">Más de lo que tenía</span>
                          ) : uso.abierto ? (
                            <span className="texto-aviso">Falta anotar · queda en corte</span>
                          ) : uso.metrosQuedan === 0 ? (
                            <span className="etiqueta ANULADA">Agotado</span>
                          ) : (
                            <span><strong>{formatoNumero(uso.metrosQuedan)} m</strong> vuelven a bodega</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                {usoRollos.length > 1 && (
                  <tfoot>
                    <tr>
                      <th colSpan={2}>Total ({usoRollos.length} rollos)</th>
                      <th className="num">{formatoNumero(totalUso.tenia)} m</th>
                      <th className="num">{formatoNumero(totalUso.usados)} m</th>
                      <th></th>
                      <th>
                        {formatoNumero(totalUso.quedan)} m vuelven a bodega
                        {totalUso.sinAnotar > 0 && <div className="nota texto-aviso">{totalUso.sinAnotar} sin anotar</div>}
                      </th>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        )}
      </div>

      {/* 6. Observaciones y guardar */}
      <div className="tarjeta">
        <h2 className="paso"><span>6</span> Observaciones y guardar</h2>
        <div className="campo">
          <label htmlFor="observaciones">Observaciones</label>
          <textarea id="observaciones" rows={3} maxLength={2000} value={d.observaciones}
            placeholder="Ej.: quedan 4 rollos; sobró tela para 8,10 m…" onChange={(e) => cambiar('observaciones', e.target.value)} />
        </div>
        {faltaTemporizador && <p className="nota texto-error" style={{ marginBottom: '.5rem' }}>{faltaTemporizador}</p>}
        <button type="submit" className="grande" disabled={enviando || Boolean(faltaTemporizador)}>
          {enviando ? 'Guardando…' : textoBoton}
        </button>
      </div>
      </fieldset>
      {verRollo && (
        <div className="modal-fondo" onClick={() => setVerRollo(null)} onKeyDown={(e) => e.key === 'Escape' && setVerRollo(null)}>
          <div className="modal-rollo" role="dialog" aria-modal="true" aria-label={`Rollo ${verRollo.codigo}`} onClick={(e) => e.stopPropagation()}>
            <div className="modal-titulo">
              <strong>Rollo {verRollo.codigo}</strong>
              <button type="button" className="quitar-trazo" aria-label="Cerrar" autoFocus onClick={() => setVerRollo(null)}>✕</button>
            </div>
            <dl className="datos-ficha">
              <div><dt>Tela</dt><dd>{verRollo.tela}{verRollo.color ? ` · ${verRollo.color}` : ''}</dd></div>
              <div>
                <dt>Metros</dt>
                <dd>
                  {verRollo.metros !== null ? `${formatoNumero(verRollo.metros)} m` : '—'}
                  {verRollo.llegoCon != null && verRollo.metros !== verRollo.llegoCon && ` (llegó con ${formatoNumero(verRollo.llegoCon)} m)`}
                </dd>
              </div>
              {verRollo.pedido ? (
                <>
                  <div><dt>Pedido (OC)</dt><dd>{verRollo.pedido}</dd></div>
                  <div><dt>Proveedor</dt><dd>{verRollo.proveedor}</dd></div>
                  <div><dt>Rollo</dt><dd>{verRollo.numero} de {verRollo.total}</dd></div>
                  <div><dt>Llegó</dt><dd>{verRollo.llegada ?? '—'}</dd></div>
                </>
              ) : (
                <>
                  <div><dt>Origen</dt><dd>QR solicitado sin OC</dd></div>
                  <div><dt>Solicitado</dt><dd>{verRollo.solicitadoEn ? formatoFechaHora(verRollo.solicitadoEn) : '—'}</dd></div>
                  {verRollo.observacion && <div><dt>Observación</dt><dd>{verRollo.observacion}</dd></div>}
                </>
              )}
              <div><dt>Registrado (escaneado)</dt><dd>{verRollo.registradoEn ? formatoFechaHora(verRollo.registradoEn) : 'Aún no'}</dd></div>
              <div>
                <dt>Usado en corte</dt>
                <dd>{verRollo.usadoEn?.length ? verRollo.usadoEn.map((o) => `OP ${o.op}`).join(', ') : 'No se ha usado en otra orden'}</dd>
              </div>
            </dl>
            <button type="button" className="secundario" onClick={() => setVerRollo(null)}>Cerrar</button>
          </div>
        </div>
      )}
    </form>
  );
}
