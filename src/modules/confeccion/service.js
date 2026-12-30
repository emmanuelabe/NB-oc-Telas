// Acceso a datos de Confección. Solo este archivo habla con las tablas "ordenes_confeccion",
// "sesiones_confeccion", "categorias_prenda" y "procesos_confeccion".
import { prisma } from '@/lib/prisma';
import { deFechaDB } from '@/lib/formato';
import { tallasDeHoja } from '@/lib/tallas';
import { telasDeFicha } from '@/lib/telas-ficha';
import { alMinuto, diaDe, diaTexto, minutosSesion, resumenConfeccion } from '@/lib/confeccion';

const iso = (d) => (d ? d.toISOString() : null);
const OPCIONES_TX = { maxWait: 10_000, timeout: 30_000 };
const PROCESO = { select: { id: true, nombre: true, filaCosto: true } };
const SESIONES = {
  orderBy: [{ inicio: 'asc' }, { id: 'asc' }],
  include: { proceso: PROCESO, usuario: { select: { nombre: true } } },
};
const CONFECCION = {
  include: {
    categoria: true,
    iniciadaPor: { select: { nombre: true } },
    terminadaPor: { select: { nombre: true } },
    sesiones: SESIONES,
  },
};
/** Lo que se muestra de la orden de trabajo (sin los tiempos de Corte). */
const ORDEN = {
  id: true,
  op: true,
  referencia: true,
  fecha: true,
  descripcion: true,
  estado: true,
  finalizadaEn: true,
  telas: true,
  tallas: true,
  imagenes: true,
  ordenCorte: { select: { id: true, colores: { select: { tela: true, tallas: true } } } },
  confeccion: CONFECCION,
};

function aPlano(o) {
  const c = o.confeccion;
  const telas = (Array.isArray(o.telas) ? o.telas : []).filter((t) => t?.tela);
  return {
    id: o.id, // el de la orden de trabajo
    op: o.op,
    referencia: o.referencia,
    fecha: o.fecha ? deFechaDB(o.fecha) : null,
    descripcion: o.descripcion ?? '',
    cortadaEn: iso(o.finalizadaEn),
    telas: telas.map((t) => [t.tela, t.color].filter(Boolean).join(' · ')),
    dibujo: (Array.isArray(o.imagenes) ? o.imagenes : []).find((i) => i.tipo === 'frente')?.url ?? null,
    unidades: o.ordenCorte ? tallasDeHoja(o.tallas, o.ordenCorte.colores).total : null,
    tallas: o.ordenCorte ? tallasDeHoja(o.tallas, o.ordenCorte.colores).filas.filter((f) => f.total > 0).map((f) => ({ talla: f.talla, total: f.total })) : [],
    estado: c?.estado ?? 'POR_INICIAR',
    confeccion: c
      ? {
          estado: c.estado,
          tejido: c.categoria.tejido,
          categoriaId: c.categoriaId,
          categoria: c.categoria.nombre,
          iniciadaEn: iso(c.iniciadaEn),
          iniciadaPor: c.iniciadaPor.nombre,
          terminadaEn: iso(c.terminadaEn),
          terminadaPor: c.terminadaPor?.nombre ?? null,
          sesiones: c.sesiones.map((s) => ({
            id: s.id,
            proceso: s.proceso,
            personas: s.personas,
            inicio: iso(s.inicio),
            fin: iso(s.fin),
            nota: s.nota ?? '',
            usuario: s.usuario.nombre,
          })),
        }
      : null,
  };
}

function filtroBusqueda(q) {
  const t = String(q ?? '').trim();
  if (!t) return {};
  const contiene = { contains: t, mode: 'insensitive' };
  return { OR: [{ op: contiene }, { referencia: contiene }, { descripcion: contiene }] };
}

/** Tablero: referencias que ya salieron de Corte (por iniciar), en proceso y las últimas terminadas. */
export async function tableroConfeccion({ busqueda = '' } = {}) {
  const filtro = filtroBusqueda(busqueda);
  const base = { estado: 'FINALIZADA', ...filtro };
  const [porIniciar, enProceso, terminadas] = await Promise.all([
    prisma.ordenTrabajo.findMany({ where: { ...base, confeccion: null }, orderBy: [{ finalizadaEn: 'asc' }, { id: 'asc' }], take: 200, select: ORDEN }),
    prisma.ordenTrabajo.findMany({ where: { ...filtro, confeccion: { estado: 'EN_PROCESO' } }, orderBy: { confeccion: { iniciadaEn: 'asc' } }, take: 200, select: ORDEN }),
    prisma.ordenTrabajo.findMany({ where: { ...filtro, confeccion: { estado: 'TERMINADA' } }, orderBy: { confeccion: { terminadaEn: 'desc' } }, take: busqueda ? 100 : 20, select: ORDEN }),
  ]);
  return { porIniciar: porIniciar.map(aPlano), enProceso: enProceso.map(aPlano), terminadas: terminadas.map(aPlano) };
}

/** Cuántas referencias ya cortadas esperan a Confección (aviso del menú). */
export const contarPorConfeccionar = () => prisma.ordenTrabajo.count({ where: { estado: 'FINALIZADA', confeccion: null } });

/** Una referencia en Confección, o null si no existe o Corte todavía no la termina. */
export async function obtenerConfeccion(ordenTrabajoId) {
  const o = await prisma.ordenTrabajo.findUnique({ where: { id: ordenTrabajoId }, select: ORDEN });
  if (!o || (o.estado !== 'FINALIZADA' && !o.confeccion)) return null;
  return aPlano(o);
}

/** Tejido que se propone al iniciar: el de la tela principal en el inventario (PLANO o PUNTO), o ''. */
export async function tejidoSugerido(ordenTrabajoId) {
  const o = await prisma.ordenTrabajo.findUnique({ where: { id: ordenTrabajoId }, select: { telas: true } });
  const telas = (Array.isArray(o?.telas) ? o.telas : []).filter((t) => t?.tela).slice(0, 1);
  if (!telas.length) return '';
  const catalogo = await prisma.tela.findMany({ select: { referencia: true, color: true, material: true } });
  const enInventario = telasDeFicha(telas, catalogo.map((t) => ({ referencia: t.referencia, color: t.color ?? '' })))[0];
  const nombre = enInventario?.referencia ?? enInventario?.tela ?? '';
  const material = catalogo.find((t) => t.referencia === nombre && t.material)?.material;
  return material === 'INDIGO' ? 'PLANO' : material ?? '';
}

/** Empieza la confección de una referencia que ya terminó Corte. */
export async function iniciarConfeccion(ordenTrabajoId, categoriaId, usuarioId) {
  const [orden, categoria] = await Promise.all([
    prisma.ordenTrabajo.findUnique({ where: { id: ordenTrabajoId }, select: { estado: true, confeccion: { select: { id: true } } } }),
    prisma.categoriaPrenda.findUnique({ where: { id: categoriaId } }),
  ]);
  if (!orden) return { ok: false, error: 'La orden no existe' };
  if (orden.confeccion) return { ok: false, error: 'Esta referencia ya estaba iniciada en Confección' };
  if (orden.estado !== 'FINALIZADA') return { ok: false, error: 'Corte todavía no termina esta orden' };
  if (!categoria?.activa) return { ok: false, error: 'Escoge la categoría de la prenda' };
  try {
    await prisma.ordenConfeccion.create({ data: { ordenTrabajoId, categoriaId, iniciadaPorId: usuarioId } });
  } catch (e) {
    if (e?.code === 'P2002') return { ok: false, error: 'Esta referencia ya estaba iniciada en Confección' };
    throw e;
  }
  return { ok: true };
}

/** Corrige el tejido y la categoría de la prenda. */
export async function cambiarCategoria(ordenTrabajoId, categoriaId) {
  const categoria = await prisma.categoriaPrenda.findUnique({ where: { id: categoriaId } });
  if (!categoria) return { ok: false, error: 'Escoge la categoría de la prenda' };
  const r = await prisma.ordenConfeccion.updateMany({ where: { ordenTrabajoId, estado: 'EN_PROCESO' }, data: { categoriaId } });
  return r.count ? { ok: true } : { ok: false, error: CERRADA };
}

const CERRADA = 'La confección de esta referencia ya se terminó: no se le pueden cambiar tiempos';

/** Aparta la confección de una referencia mientras se le cambian tiempos. */
async function apartar(tx, ordenTrabajoId) {
  await tx.$queryRaw`SELECT id FROM ordenes_confeccion WHERE orden_trabajo_id = ${ordenTrabajoId} FOR UPDATE`;
  const c = await tx.ordenConfeccion.findUnique({ where: { ordenTrabajoId }, include: { sesiones: true, ordenTrabajo: { select: { fecha: true, creadoEn: true } } } });
  if (!c) return { error: 'Primero inicia la confección de esta referencia' };
  if (c.estado !== 'EN_PROCESO') return { error: CERRADA };
  return { c };
}

/** Revisa las horas de una sesión. Devuelve el error, o null. */
function errorHoras(inicio, fin, ahora = new Date()) {
  if (inicio > ahora) return 'La hora de inicio no puede ser después de ahora';
  if (!fin) return diaDe(inicio) === diaDe(ahora) ? null : 'Si la sesión es de otro día, escribe también a qué hora terminó';
  if (fin > ahora) return 'La hora de fin no puede ser después de ahora';
  if (diaDe(fin) !== diaDe(inicio)) return 'La sesión empieza y termina el mismo día: escribe a qué hora terminó ese día';
  if (fin <= inicio) return 'La hora de fin debe ser después de la de inicio';
  return null;
}

/** Primer día posible de una sesión: el de la ficha (o cuando entró a la app, si fue antes). Ataja años mal escritos. */
const primerDia = ({ fecha, creadoEn }) => [diaDe(creadoEn), fecha && deFechaDB(fecha)].filter(Boolean).sort()[0];

/** Botón "Iniciar ahora": empieza una sesión con la hora de este momento. */
export async function iniciarSesion(ordenTrabajoId, { procesoId, personas }, usuarioId) {
  return guardarSesion(ordenTrabajoId, null, { procesoId, personas, inicio: alMinuto(new Date()), fin: null, nota: null }, usuarioId);
}

/** Crea (sesionId null) o corrige una sesión con las horas que escribió la supervisora. */
export async function guardarSesion(ordenTrabajoId, sesionId, datos, usuarioId) {
  const mal = errorHoras(datos.inicio, datos.fin);
  if (mal) return { ok: false, error: mal };
  return prisma.$transaction(async (tx) => {
    const { c, error } = await apartar(tx, ordenTrabajoId);
    if (error) return { ok: false, error };
    const previa = sesionId ? c.sesiones.find((s) => s.id === sesionId) : null;
    if (sesionId && !previa) return { ok: false, error: 'Esa sesión ya no existe' };
    const desde = primerDia(c.ordenTrabajo);
    if (diaDe(datos.inicio) < desde) return { ok: false, error: `La ficha de esta orden es del ${diaTexto(desde)}: revisa la fecha de la sesión` };
    if (datos.fin && minutosSesion(datos).minutos === 0) return { ok: false, error: 'Esas horas caen todas en el descanso: no queda ningún minuto trabajado' };
    const repetida = datos.fin && c.sesiones.some((s) => s.id !== sesionId && s.procesoId === datos.procesoId && s.personas === datos.personas && s.fin
      && s.inicio.getTime() === datos.inicio.getTime() && s.fin.getTime() === datos.fin.getTime() && (s.nota ?? '') === (datos.nota ?? ''));
    if (repetida) return { ok: false, error: 'Esa sesión ya está registrada. Si es otro grupo de personas, escríbelo en la nota' };
    const proceso = await tx.procesoConfeccion.findUnique({ where: { id: datos.procesoId } });
    if (!proceso || (!proceso.activo && previa?.procesoId !== proceso.id)) return { ok: false, error: 'Escoge el proceso' };
    // Doble clic en "Iniciar ahora": el mismo proceso no queda dos veces en curso con la misma hora.
    if (!sesionId && c.sesiones.some((s) => s.procesoId === datos.procesoId && !s.fin && !datos.fin && s.inicio.getTime() === datos.inicio.getTime())) {
      return { ok: true };
    }
    if (previa) await tx.sesionConfeccion.update({ where: { id: previa.id }, data: { ...datos, usuarioId } });
    else await tx.sesionConfeccion.create({ data: { ...datos, ordenConfeccionId: c.id, usuarioId } });
    return { ok: true };
  }, OPCIONES_TX);
}

/** Botón "Terminar ahora": cierra la sesión con la hora de este momento. */
export async function terminarSesion(ordenTrabajoId, sesionId) {
  return prisma.$transaction(async (tx) => {
    const { c, error } = await apartar(tx, ordenTrabajoId);
    if (error) return { ok: false, error };
    const s = c.sesiones.find((x) => x.id === sesionId);
    if (!s) return { ok: false, error: 'Esa sesión ya no existe' };
    if (s.fin) return { ok: true };
    const fin = alMinuto(new Date());
    if (diaDe(fin) !== diaDe(s.inicio)) return { ok: false, error: 'Esta sesión quedó abierta de otro día: tócale Corregir y escribe a qué hora terminó' };
    if (fin <= s.inicio) return { ok: false, error: 'Acaba de empezar: espera un minuto, o elimínala si fue un error' };
    await tx.sesionConfeccion.update({ where: { id: s.id }, data: { fin } });
    return { ok: true };
  }, OPCIONES_TX);
}

export async function eliminarSesion(ordenTrabajoId, sesionId) {
  return prisma.$transaction(async (tx) => {
    const { c, error } = await apartar(tx, ordenTrabajoId);
    if (error) return { ok: false, error };
    await tx.sesionConfeccion.deleteMany({ where: { id: sesionId, ordenConfeccionId: c.id } });
    return { ok: true };
  }, OPCIONES_TX);
}

/** La referencia ya quedó confeccionada: se cierran sus tiempos. */
export async function terminarConfeccion(ordenTrabajoId, usuarioId) {
  return prisma.$transaction(async (tx) => {
    const { c, error } = await apartar(tx, ordenTrabajoId);
    if (error) return { ok: false, error };
    if (!c.sesiones.length) return { ok: false, error: 'Todavía no tiene ninguna sesión registrada' };
    if (c.sesiones.some((s) => !s.fin)) return { ok: false, error: 'Hay una sesión en curso: primero anota a qué hora terminó' };
    await tx.ordenConfeccion.update({ where: { id: c.id }, data: { estado: 'TERMINADA', terminadaEn: new Date(), terminadaPorId: usuarioId } });
    return { ok: true };
  }, OPCIONES_TX);
}

/** El administrador la vuelve a abrir para corregir tiempos. */
export async function reabrirConfeccion(ordenTrabajoId) {
  const r = await prisma.ordenConfeccion.updateMany({
    where: { ordenTrabajoId, estado: 'TERMINADA' },
    data: { estado: 'EN_PROCESO', terminadaEn: null, terminadaPorId: null },
  });
  return r.count ? { ok: true } : { ok: false, error: 'Esta referencia no está terminada' };
}

// ---------- Categorías y procesos ----------

export const listarCategorias = ({ soloActivas = false } = {}) =>
  prisma.categoriaPrenda.findMany({
    where: soloActivas ? { activa: true } : undefined,
    orderBy: [{ tejido: 'asc' }, { activa: 'desc' }, { nombre: 'asc' }],
    include: { _count: { select: { ordenes: true } } },
  });

export const listarProcesos = ({ soloActivos = false } = {}) =>
  prisma.procesoConfeccion.findMany({
    where: soloActivos ? { activo: true } : undefined,
    orderBy: [{ activo: 'desc' }, { id: 'asc' }],
    include: { _count: { select: { sesiones: true } } },
  });

/** Crea o renombra (id) una categoría. Dos con el mismo nombre en el mismo tejido no se permiten. */
export async function guardarCategoria(id, { tejido, nombre }) {
  const otra = await prisma.categoriaPrenda.findFirst({ where: { tejido, nombre: { equals: nombre, mode: 'insensitive' }, NOT: id ? { id } : undefined } });
  if (otra) return { ok: false, error: `Ya existe la categoría ${otra.nombre}${otra.activa ? '' : ' (está desactivada: actívala)'}` };
  if (id) await prisma.categoriaPrenda.update({ where: { id }, data: { nombre } });
  else await prisma.categoriaPrenda.create({ data: { tejido, nombre } });
  return { ok: true };
}

export async function guardarProceso(id, { nombre, filaCosto }) {
  const otro = await prisma.procesoConfeccion.findFirst({ where: { nombre: { equals: nombre, mode: 'insensitive' }, NOT: id ? { id } : undefined } });
  if (otro) return { ok: false, error: `Ya existe el proceso ${otro.nombre}${otro.activo ? '' : ' (está desactivado: actívalo)'}` };
  if (id) await prisma.procesoConfeccion.update({ where: { id }, data: { nombre, filaCosto } });
  else await prisma.procesoConfeccion.create({ data: { nombre, filaCosto } });
  return { ok: true };
}

export const activarCategoria = (id, activa) => prisma.categoriaPrenda.update({ where: { id }, data: { activa } });
export const activarProceso = (id, activo) => prisma.procesoConfeccion.update({ where: { id }, data: { activo } });

/** Minutos-persona registrados en Confección en los últimos `dias` días (para revisar el valor del minuto). */
export async function minutosRegistrados(dias = 30) {
  const sesiones = await prisma.sesionConfeccion.findMany({
    where: { inicio: { gte: new Date(Date.now() - dias * 24 * 3600 * 1000) }, fin: { not: null } },
    include: { proceso: PROCESO },
  });
  return resumenConfeccion(sesiones).persona;
}
