// Importa a la base las fichas técnicas (OP) que Diseño guarda en Excel en la carpeta FICHAS de
// Trazos3. Lo usa el agente de fichas (scripts/agente-fichas.mjs), que corre en un PC de la oficina,
// lee la carpeta por la red y llama esto por cada archivo nuevo o cambiado. Recibe su propio
// cliente de Prisma (db) porque el agente puede vigilar varias bases.
//
// Reglas:
// - OP nueva → PENDIENTE (le aparece a Cortes). En la carga inicial (historico) → HISTORICA: se busca e
//   imprime, pero no sale en pendientes.
// - Diseño cambió el Excel:
//   · si la orden está PENDIENTE, EN_PROCESO o HISTORICA se actualiza con lo nuevo; una HISTORICA vuelve a
//     PENDIENTE solo si le cambió algún dato, no si apenas la abrió o la guardó (decisión de Emmanuel);
//   · manda el Excel: sus tallas reemplazan las que se hayan editado en la página (decisión de Emmanuel);
//   · si ya está EN_PROCESO, además se avisa a Corte qué cambió. Los tiempos, los rollos y la hoja de corte
//     no se tocan;
//   · si ya está FINALIZADA la ficha no se cambia (ya se cortó con ella): solo se avisa qué cambió;
//   · una ANULADA se deja anulada (solo se actualiza la huella del archivo).
// - Todo archivo nuevo entra. Si Diseño copió otra ficha y aún no le cambió los datos (el Excel dice la
//   OP y la referencia de otra orden que ya es de otro archivo), entra con la OP y la referencia del
//   nombre del archivo, tal cual con lo que traiga, y con un aviso para que Diseño la corrija. Las copias
//   viejas que ya estaban en la carpeta se siguen dejando por fuera (ver esFichaNueva).
// - Lo que llena Corte en la página (proporción real de cada talla, color y precios de las telas, promedio
//   real) se conserva al actualizar.
// - Cada cambio queda en el historial de la ficha (cambios_ficha), con lo que había antes.
import { aFechaDB } from '@/lib/formato';
import { SUBPROCESOS_FIJOS, CAMPOS_PRECIO } from '@/lib/trabajo';
import { diferenciasFicha } from '@/lib/cambios-ficha';
import { opDelNombre } from '@/lib/ficha-excel';

// Los dibujos que salen del Excel se llaman "/api/uploads/0ecce100-…" (los subidos en la página no).
const esDibujoDelExcel = (img) => String(img?.url ?? '').includes('/0ecce100-');

// Al hacer este cambio había en FICHAS unas 26 copias viejas con datos de otra OP: no son órdenes nuevas y
// no deben caerle a Cortes como pendientes. Nueva = OP posterior a la última de ese día, o guardada desde entonces.
const ULTIMA_OP_ANTES = 11980;
const DESDE = new Date('2026-12-21T00:00:00-05:00');
const esFichaNueva = (op, modificado) => Number(op) > ULTIMA_OP_ANTES || modificado >= DESDE;

const normal = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase();

const SELECT = {
  id: true, op: true, referencia: true, estado: true, archivo: true, archivoHash: true, actualizadoEn: true,
  fecha: true, molde: true, plu: true, descripcion: true, lavado: true, hilos: true, procesos: true, marquilla: true, especificaciones: true,
  insumos: true, tallas: true, telas: true, precios: true, imagenes: true,
  ordenCorte: { select: { id: true } },
};

/** Alguien cambió la orden en la página mientras se leía el Excel: se vuelve a intentar con lo nuevo. */
class CambioMientrasTanto extends Error {
  constructor() {
    super('la orden cambió en la página mientras se actualizaba');
  }
}

/**
 * Guarda la orden y su historial juntos, solo si nadie la cambió desde que se leyó (así no se pisa, por
 * ejemplo, la fila REAL que Corte acaba de guardar).
 */
async function guardarCambio(db, existente, data, registro = null) {
  await db.$transaction(async (tx) => {
    const r = await tx.ordenTrabajo.updateMany({ where: { id: existente.id, actualizadoEn: existente.actualizadoEn }, data });
    if (!r.count) throw new CambioMientrasTanto();
    // La hoja de corte lleva la OP de su orden de trabajo.
    if (existente.ordenCorte && data.op && data.op !== existente.op) {
      await tx.ordenCorte.update({ where: { id: existente.ordenCorte.id }, data: { op: data.op } });
    }
    if (registro?.cambios.length) await tx.cambioFicha.create({ data: { ordenTrabajoId: existente.id, origen: 'EXCEL', ...registro } });
  }, { maxWait: 10_000, timeout: 30_000 });
}

/** Lo que Corte escribió de una talla en la hoja de corte: la proporción real y el total de prendas. */
const deCorte = (t) => ({
  ...(t?.real ? { real: t.real } : {}),
  ...(Number.isInteger(t?.totalReal) ? { totalReal: t.totalReal } : {}),
});

/** Datos de la ficha para la base, conservando lo que se llenó en la página. */
function datosPara(d, anterior = null) {
  const tallasAntes = Array.isArray(anterior?.tallas) ? anterior.tallas : [];
  const telasAntes = Array.isArray(anterior?.telas) ? anterior.telas : [];
  const tallas = d.tallas.map((t) => {
    const previa = tallasAntes.find((x) => normal(x.talla) === normal(t.talla));
    return { ...t, ...deCorte(previa) };
  });
  // Una talla que Diseño quitó pero ya tiene lo REAL de Corte se queda (sin proporción).
  for (const t of tallasAntes) {
    if (Object.keys(deCorte(t)).length && !tallas.some((x) => normal(x.talla) === normal(t.talla))) tallas.push({ ...t, proporcion: '' });
  }
  // Si la misma tela sale varias veces (una por color), cada fila se empareja con la suya, en orden.
  const sinUsar = [...telasAntes];
  const telas = d.telas.map((t) => {
    const i = sinUsar.findIndex((x) => normal(x.tela) === normal(t.tela));
    const previa = i < 0 ? null : sinUsar.splice(i, 1)[0];
    // Lo llenado en la página se conserva, salvo que el Excel ya traiga ese dato (p. ej. el precio).
    const guardar = [...CAMPOS_PRECIO, 'color', 'promedioReal'].filter((k) => previa?.[k] && !t[k]);
    return { ...t, ...Object.fromEntries(guardar.map((k) => [k, previa[k]])) };
  });
  const imagenesAntes = Array.isArray(anterior?.imagenes) ? anterior.imagenes : [];
  // Si esta vez no salió ningún dibujo del Excel (falló al pasarlo a imagen), se dejan los que había.
  const dibujos = d.imagenes?.length ? d.imagenes : imagenesAntes.filter(esDibujoDelExcel);
  return {
    op: d.op,
    referencia: d.referencia,
    fecha: d.fecha ? aFechaDB(d.fecha) : null,
    molde: d.molde,
    plu: d.plu,
    descripcion: d.descripcion,
    lavado: d.lavado,
    hilos: d.hilos,
    procesos: d.procesos,
    marquilla: d.marquilla,
    especificaciones: d.especificaciones,
    insumos: d.insumos,
    tallas,
    telas,
    precios: d.precios ?? [],
    // Dibujos del Excel (frente y espalda) + las fotos que se subieron en la página, que se conservan.
    imagenes: [...dibujos, ...imagenesAntes.filter((i) => !esDibujoDelExcel(i))].slice(0, 12),
  };
}

/**
 * Importa un archivo ya leído.
 *   archivo: ruta relativa dentro de FICHAS (ej. "11978(60891).xls")
 *   modificado: Date de la última modificación del archivo
 *   hash: huella del contenido (sha1 en hex)
 *   leido: resultado de leerFichaExcel
 *   historico: true en la carga inicial
 *   enCarpeta: Set con los archivos que hay ahora en FICHAS (para reconocer copias de la misma OP)
 * → { accion: 'nueva' | 'actualizada' | 'igual' | 'avisada' | 'duplicada' | 'error', id?, estado?, error? }
 */
export async function importarFicha(db, datos) {
  for (let intento = 1; ; intento++) {
    try {
      return await importarUnaVez(db, datos);
    } catch (e) {
      if (!(e instanceof CambioMientrasTanto) || intento >= 3) throw e;
    }
  }
}

async function importarUnaVez(db, { archivo, modificado, hash, leido, historico = false, forzar = false, enCarpeta = null }) {
  if (!leido?.ok) return { accion: 'error', error: leido?.error || 'No se pudo leer' };
  let d = leido.datos;
  const advertencias = [...(leido.advertencias ?? [])];

  // Ficha copiada de otra sin corregir: el Excel trae la OP y la referencia de otra orden que ya es de
  // otro archivo. Se carga con las del nombre del archivo para que no se quede por fuera.
  const delNombre = opDelNombre(archivo);
  if (delNombre && esFichaNueva(delNombre.op, modificado) && (normal(delNombre.op) !== normal(d.op) || normal(delNombre.referencia) !== normal(d.referencia))) {
    const otra = await db.ordenTrabajo.findUnique({ where: { op_referencia: { op: d.op, referencia: d.referencia } }, select: { archivo: true } });
    if (otra && otra.archivo && otra.archivo !== archivo) {
      advertencias.push(
        `El Excel trae los datos de la OP ${d.op} · Ref. ${d.referencia} (${otra.archivo}); se cargó como OP ${delNombre.op} · Ref. ${delNombre.referencia}, como dice el nombre del archivo. Diseño debe corregir la ficha.`,
      );
      d = { ...d, op: delNombre.op, referencia: delNombre.referencia };
    }
  }
  const huella = { archivo, archivoModificado: modificado, archivoHash: hash };

  // Primero por el archivo (así sigue siendo la misma aunque Diseño corrija la referencia), luego por OP + referencia.
  const existente =
    (await db.ordenTrabajo.findFirst({ where: { archivo }, select: SELECT })) ??
    (await db.ordenTrabajo.findUnique({ where: { op_referencia: { op: d.op, referencia: d.referencia } }, select: SELECT }));

  if (!existente) {
    try {
      const o = await db.ordenTrabajo.create({
        data: {
          ...datosPara(d),
          ...huella,
          advertencias,
          origen: 'EXCEL',
          estado: historico ? 'HISTORICA' : 'PENDIENTE',
          subprocesos: { create: SUBPROCESOS_FIJOS.map((tipo) => ({ tipo })) },
        },
        select: { id: true, estado: true },
      });
      return { accion: 'nueva', id: o.id, estado: o.estado };
    } catch (e) {
      if (e?.code === 'P2002') return { accion: 'error', error: `Ya hay otra orden con la OP ${d.op} y la referencia ${d.referencia}` };
      throw e;
    }
  }

  // Otro archivo de la carpeta ya es esta OP + referencia (Diseño dejó dos Excel con la misma OP): no se
  // toca, para que las dos copias no se pisen una a otra en cada vuelta ni la vuelvan a pendientes.
  if (existente.archivo && existente.archivo !== archivo && enCarpeta?.has(existente.archivo)) {
    return { accion: 'duplicada', id: existente.id, estado: existente.estado, otro: existente.archivo };
  }

  if (existente.archivoHash === hash && !forzar) {
    // El archivo se guardó sin cambios (o solo cambió la fecha): nada más que la huella.
    await db.ordenTrabajo.update({ where: { id: existente.id }, data: { archivoModificado: modificado, archivo } });
    return { accion: 'igual', id: existente.id, estado: existente.estado };
  }

  // Si Diseño cambió la OP o la referencia en la ficha, que no choque con otra orden.
  if (normal(existente.op) !== normal(d.op) || normal(existente.referencia) !== normal(d.referencia)) {
    const otra = await db.ordenTrabajo.findUnique({ where: { op_referencia: { op: d.op, referencia: d.referencia } }, select: { id: true } });
    if (otra && otra.id !== existente.id) {
      return { accion: 'error', error: `El archivo ahora dice OP ${d.op} · Ref. ${d.referencia}, pero esa ya es otra orden` };
    }
  }

  if (existente.estado === 'ANULADA') {
    await guardarCambio(db, existente, huella);
    return { accion: 'igual', id: existente.id, estado: existente.estado };
  }

  const nuevos = datosPara(d, existente);
  const cambios = diferenciasFicha(existente, nuevos);

  if (existente.estado === 'FINALIZADA') {
    // Ya se cortó con esa ficha: no se cambia, solo se avisa (y se agregan los dibujos si no tenía).
    const imagenes = Array.isArray(existente.imagenes) ? existente.imagenes : [];
    const sinDibujos = !imagenes.some((i) => i.tipo === 'frente' || i.tipo === 'espalda');
    const dibujos = sinDibujos && d.imagenes?.length ? { imagenes: [...d.imagenes, ...imagenes].slice(0, 12) } : {};
    // Releída a la fuerza, o guardada sin cambiar nada de la ficha: no hay nada que avisar.
    if (existente.archivoHash === hash || !cambios.length) {
      await guardarCambio(db, existente, { ...huella, ...dibujos });
      return { accion: 'igual', id: existente.id, estado: existente.estado };
    }
    await guardarCambio(db, existente, { ...huella, ...dibujos, cambioDisenoEn: new Date() }, { cambios, aplicado: false, revisado: false });
    return { accion: 'avisada', id: existente.id, estado: existente.estado };
  }

  const enProceso = existente.estado === 'EN_PROCESO';
  // Una histórica a la que Diseño le cambió algún dato pasa a pendientes (abrirla o guardarla igual no basta,
  // aunque cambie la huella del archivo; tampoco si solo se releyó a la fuerza).
  const estado = existente.estado === 'HISTORICA' && !historico && existente.archivoHash !== hash && cambios.length ? 'PENDIENTE' : existente.estado;
  // Con la orden en proceso se avisa a Corte; si no cambió nada de la ficha, un aviso que ya estaba se deja igual.
  const aviso = !enProceso ? { cambioDisenoEn: null } : cambios.length ? { cambioDisenoEn: new Date() } : {};
  try {
    await guardarCambio(db, existente, { ...nuevos, ...huella, advertencias, origen: 'EXCEL', estado, ...aviso }, { cambios, revisado: !enProceso });
  } catch (e) {
    if (e?.code === 'P2002') return { accion: 'error', error: `Ya hay otra orden u hoja de corte con la OP ${d.op} y la referencia ${d.referencia}` };
    throw e;
  }
  return { accion: cambios.length ? 'actualizada' : 'igual', id: existente.id, estado };
}

/** Lo que ya hay importado de la carpeta: Map(archivo → { modificado: ms, hash }). */
export async function importadosDeLaCarpeta(db) {
  const lista = await db.ordenTrabajo.findMany({
    where: { archivo: { not: null } },
    select: { archivo: true, archivoModificado: true, archivoHash: true },
  });
  return new Map(lista.map((o) => [o.archivo, { modificado: o.archivoModificado?.getTime() ?? 0, hash: o.archivoHash }]));
}

