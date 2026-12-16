// Historial de impresiones de etiquetas en la Brother (tabla impresiones_etiquetas):
// quién pidió, desde qué equipo, qué rollos y, si falló, el motivo. Se ve en Telas → Escáner.
import { prisma } from '@/lib/prisma';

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
    if (m && ult && ult.prefijo === m[1] && Number(m[2]) === ult.hasta + 1) {
      ult.hasta = Number(m[2]);
      ult.fin = c;
    } else grupos.push(m ? { prefijo: m[1], desde: Number(m[2]), hasta: Number(m[2]), inicio: c, fin: c } : { inicio: c, fin: c });
  }
  return grupos.map((g) => (g.inicio === g.fin ? g.inicio : `${g.inicio} a ${g.fin}`)).join(', ');
}

/** Números de OC que aparecen en las líneas de las etiquetas ("OC 125 · Proveedor"). */
function ordenesDe(etiquetas) {
  const numeros = new Set();
  for (const e of etiquetas) {
    for (const l of Array.isArray(e?.lineas) ? e.lineas : []) {
      const m = /\bOC\s+([\w-]+)/.exec(String(l));
      if (m) numeros.add(m[1]);
    }
  }
  return numeros.size ? [...numeros].join(', ').slice(0, 200) : null;
}

/** Guarda una impresión (bien o con error). No interrumpe la impresión si falla el registro. */
export async function registrarImpresion({ usuarioId, agente, impresora, etiquetas, ok, motivo, detalle }) {
  try {
    const codigos = etiquetas.map((e) => String(e?.codigo ?? '').slice(0, 20)).filter(Boolean);
    await prisma.impresionEtiquetas.create({
      data: {
        usuarioId,
        equipo: equipoDesde(agente),
        impresora: String(impresora).slice(0, 80),
        cantidad: etiquetas.length,
        codigos: codigos.join(','),
        ordenes: ordenesDe(etiquetas),
        ok,
        motivo: motivo ? String(motivo).slice(0, 500) : null,
        detalle: detalle ? String(detalle).slice(0, 2000) : null,
      },
    });
  } catch (e) {
    console.error('[brother] no se pudo guardar el historial:', e?.message);
  }
}

/** Últimas impresiones; con soloErrores, solo las que fallaron. */
export async function ultimasImpresiones({ soloErrores = false, limite = 50 } = {}) {
  const filas = await prisma.impresionEtiquetas.findMany({
    where: soloErrores ? { ok: false } : {},
    orderBy: { id: 'desc' },
    take: limite,
    include: { usuario: { select: { nombre: true } } },
  });
  return filas.map((f) => ({
    id: f.id,
    fecha: f.fecha.toISOString(),
    usuario: f.usuario.nombre,
    equipo: f.equipo,
    impresora: f.impresora,
    cantidad: f.cantidad,
    rollos: resumirCodigos(f.codigos ? f.codigos.split(',') : []),
    ordenes: f.ordenes,
    ok: f.ok,
    motivo: f.motivo,
    detalle: f.detalle,
  }));
}
