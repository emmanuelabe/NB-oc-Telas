// Solicitudes de impresión de etiquetas (tabla impresiones_etiquetas): quién pidió, desde qué
// equipo, qué rollos, en qué va y, si falló, el motivo. Se ven en el menú Impresiones.
import { prisma } from '@/lib/prisma';

export const ESTADOS_IMPRESION = {
  PENDIENTE: 'Pendiente',
  IMPRIMIENDO: 'Imprimiendo',
  IMPRESA: 'Impresa',
  ERROR: 'Error',
};

/** Nombre sencillo del equipo desde el que se pidió, a partir del navegador (User-Agent). */
export function equipoDesde(agente = '') {
  const ua = String(agente);
  if (/iPhone/i.test(ua)) return 'Celular iPhone';
  if (/iPad/i.test(ua)) return 'Tablet iPad';
  if (/Android/i.test(ua)) return /Mobile/i.test(ua) ? 'Celular Android' : 'Tablet Android';
  if (/Windows/i.test(ua)) return 'Computador Windows';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'Computador Mac';
  if (/Linux/i.test(ua)) return 'Computador Linux';
  return 'Equipo desconocido';
}

/** Une los IDs seguidos (R-00340, R-00341, R-00342 → R-00340 a R-00342) para que se lean fácil. */
export function resumirCodigos(codigos) {
  const grupos = [];
  for (const c of codigos) {
    const m = /^([A-Z]+-)(\d+)$/.exec(c);
    const ult = grupos[grupos.length - 1];
    if (m && ult?.prefijo === m[1] && Number(m[2]) === ult.hasta + 1) {
      ult.hasta = Number(m[2]);
      ult.fin = c;
    } else grupos.push(m ? { prefijo: m[1], hasta: Number(m[2]), inicio: c, fin: c } : { inicio: c, fin: c });
  }
  return grupos.map((g) => (g.inicio === g.fin ? g.inicio : `${g.inicio} a ${g.fin}`)).join(', ');
}

/** Números de OC que aparecen en las líneas de las etiquetas ("OC 125 · Proveedor"). */
function ordenesDe(etiquetas) {
  const numeros = new Set();
  for (const e of etiquetas) {
    for (const l of e.lineas) {
      const m = /\bOC\s+([\w-]+)/.exec(l);
      if (m) numeros.add(m[1]);
    }
  }
  return numeros.size ? [...numeros].join(', ').slice(0, 200) : null;
}

/** Guarda una solicitud nueva (pendiente). Las etiquetas ya vienen revisadas (validarEtiquetas). */
export async function crearSolicitud({ usuarioId, agente, impresora, etiquetas }) {
  const s = await prisma.impresionEtiquetas.create({
    data: {
      usuarioId,
      equipo: equipoDesde(agente),
      impresora: String(impresora).slice(0, 80),
      cantidad: etiquetas.length,
      codigos: etiquetas.map((e) => e.codigo).join(','),
      ordenes: ordenesDe(etiquetas),
      etiquetas,
    },
    select: { id: true },
  });
  return s.id;
}

/** En qué va una solicitud, y cuántas hay antes en la cola. */
export async function estadoSolicitud(id) {
  const s = await prisma.impresionEtiquetas.findUnique({
    where: { id },
    select: { id: true, estado: true, motivo: true, cantidad: true },
  });
  if (!s) return null;
  const antes =
    s.estado === 'PENDIENTE'
      ? await prisma.impresionEtiquetas.count({ where: { id: { lt: id }, estado: { in: ['PENDIENTE', 'IMPRIMIENDO'] } } })
      : 0;
  return { ...s, antes };
}

/** Vuelve a poner en la cola una solicitud que falló. Devuelve false si no estaba con error. */
export async function reintentarSolicitud(id) {
  const r = await prisma.impresionEtiquetas.updateMany({
    where: { id, estado: 'ERROR', etiquetas: { not: null } },
    data: { estado: 'PENDIENTE', motivo: null, detalle: null, terminadaEn: null },
  });
  return r.count > 0;
}

/** Cuántas solicitudes hay en cada estado. */
export async function contarSolicitudes() {
  const grupos = await prisma.impresionEtiquetas.groupBy({ by: ['estado'], _count: { _all: true } });
  const cuenta = { PENDIENTE: 0, IMPRIMIENDO: 0, IMPRESA: 0, ERROR: 0 };
  for (const g of grupos) cuenta[g.estado] = g._count._all;
  return cuenta;
}

/** Últimas solicitudes; con estados, solo las que están en esos estados. */
export async function ultimasSolicitudes({ estados = null, limite = 100 } = {}) {
  const filas = await prisma.impresionEtiquetas.findMany({
    where: estados ? { estado: { in: estados } } : {},
    orderBy: { id: 'desc' },
    take: limite,
    select: {
      id: true,
      fecha: true,
      terminadaEn: true,
      equipo: true,
      impresora: true,
      cantidad: true,
      codigos: true,
      ordenes: true,
      estado: true,
      intentos: true,
      motivo: true,
      detalle: true,
      etiquetas: true,
      usuario: { select: { nombre: true } },
    },
  });
  return filas.map((f) => ({
    id: f.id,
    fecha: f.fecha.toISOString(),
    terminadaEn: f.terminadaEn?.toISOString() ?? null,
    usuario: f.usuario.nombre,
    equipo: f.equipo,
    impresora: f.impresora,
    cantidad: f.cantidad,
    rollos: resumirCodigos(f.codigos ? f.codigos.split(',') : []),
    ordenes: f.ordenes,
    estado: f.estado,
    intentos: f.intentos,
    motivo: f.motivo,
    detalle: f.detalle,
    sePuedeReintentar: f.estado === 'ERROR' && f.etiquetas !== null,
  }));
}

/** Cookie con la última vez que la persona abrió Impresiones (en ms). */
export const COOKIE_IMPRESIONES_VISTAS = 'nb_impresiones_vistas';

/**
 * Errores de impresión nuevos para el aviso del menú: los de las últimas 24 horas que pasaron
 * después de la última vez que la persona abrió Impresiones. Al entrar a Impresiones se borra.
 */
export function contarErroresRecientes(vistasEn = 0) {
  const desde = Math.max(Date.now() - 24 * 60 * 60 * 1000, Number(vistasEn) || 0);
  return prisma.impresionEtiquetas.count({ where: { estado: 'ERROR', terminadaEn: { gt: new Date(desde) } } });
}
