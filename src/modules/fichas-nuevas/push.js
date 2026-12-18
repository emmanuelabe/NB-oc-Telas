import webpush from 'web-push';
import { prisma } from '@/lib/prisma';

// Notificaciones push de fichas técnicas nuevas: suenan en el celular, la tablet o el PC aunque la
// app esté cerrada. El servidor revisa cada poco si entró una ficha y la manda a los equipos del
// Administrador y de Cortes que aceptaron las notificaciones.

const REVISAR_CADA_MS = 20 * 1000;
// Solo se mandan las fichas que entraron hace poco (al prender el servidor no se avisan las viejas).
const VENTANA_MS = 15 * 60 * 1000;
const ROLES_AVISO = ['ADMIN', 'CORTE'];

const estado = globalThis.__avisosPush ?? (globalThis.__avisosPush = { iniciado: false, trabajando: false, claves: null });

/**
 * Llaves VAPID con que el servidor firma las notificaciones. Si no están en el .env
 * (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY), se crean solas la primera vez y quedan en la base.
 */
export async function clavesPush() {
  if (estado.claves) return estado.claves;
  let claves;
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    claves = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
  } else {
    const guardada = await prisma.ajuste.findUnique({ where: { clave: 'vapid' } });
    if (guardada) claves = JSON.parse(guardada.valor);
    else {
      // Si dos servidores las crean a la vez, se queda la primera que se guardó.
      await prisma.ajuste.createMany({ data: [{ clave: 'vapid', valor: JSON.stringify(webpush.generateVAPIDKeys()) }], skipDuplicates: true });
      claves = JSON.parse((await prisma.ajuste.findUnique({ where: { clave: 'vapid' } })).valor);
    }
  }
  estado.claves = claves;
  return claves;
}

/** Guarda (o pasa a esta persona) la suscripción push de un equipo. */
export async function guardarSuscripcion(usuarioId, sub, equipo) {
  const endpoint = String(sub?.endpoint || '');
  const p256dh = String(sub?.keys?.p256dh || '');
  const auth = String(sub?.keys?.auth || '');
  if (!/^https:\/\//.test(endpoint) || !p256dh || !auth) throw new Error('Suscripción no válida');
  const datos = { usuarioId, p256dh: p256dh.slice(0, 200), auth: auth.slice(0, 100), equipo: equipo ? String(equipo).slice(0, 300) : null };
  await prisma.pushSuscripcion.upsert({ where: { endpoint }, update: datos, create: { endpoint, ...datos } });
}

export async function borrarSuscripcion(endpoint) {
  if (endpoint) await prisma.pushSuscripcion.deleteMany({ where: { endpoint: String(endpoint) } });
}

async function mandar(sub, payload, claves) {
  try {
    await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, {
      vapidDetails: { subject: process.env.VAPID_SUBJECT || 'https://nautyblueoc.top', publicKey: claves.publicKey, privateKey: claves.privateKey },
      TTL: 6 * 60 * 60, // si el equipo está apagado, le llega al prender (hasta 6 horas)
      urgency: 'high',
    });
  } catch (e) {
    // El equipo quitó el permiso o la suscripción venció: se borra.
    if (e?.statusCode === 404 || e?.statusCode === 410) await borrarSuscripcion(sub.endpoint).catch(() => {});
    else console.error('[avisos push] no se pudo mandar:', e?.statusCode || '', e?.body || e?.message);
  }
}

/** Manda la notificación de cada ficha nueva que aún no se haya avisado. */
export async function enviarAvisosPush() {
  const desde = new Date(Date.now() - VENTANA_MS);
  const nuevas = await prisma.ordenTrabajo.findMany({
    where: { avisoPushEn: null, creadoEn: { gte: desde }, estado: { notIn: ['HISTORICA', 'ANULADA'] } },
    select: { id: true, op: true, referencia: true, creadoPorId: true },
    orderBy: { creadoEn: 'asc' },
  });
  if (!nuevas.length) return 0;
  const claves = await clavesPush();
  let enviadas = 0;
  for (const f of nuevas) {
    // Se marca primero: si hay dos servidores con la misma base, solo uno la manda.
    const tomada = await prisma.ordenTrabajo.updateMany({ where: { id: f.id, avisoPushEn: null }, data: { avisoPushEn: new Date() } });
    if (!tomada.count) continue;
    const subs = await prisma.pushSuscripcion.findMany({
      where: { usuario: { activo: true, rol: { in: ROLES_AVISO } }, ...(f.creadoPorId ? { usuarioId: { not: f.creadoPorId } } : {}) },
    });
    const payload = JSON.stringify({ titulo: 'Ficha técnica nueva', cuerpo: `OP ${f.op} · Ref. ${f.referencia}`, url: `/corte/trabajo/${f.id}`, tag: `ficha-${f.id}` });
    await Promise.all(subs.map((s) => mandar(s, payload, claves)));
    enviadas += subs.length;
  }
  return enviadas;
}

async function revisar() {
  if (estado.trabajando) return;
  estado.trabajando = true;
  try {
    await enviarAvisosPush();
  } catch (e) {
    console.error('[avisos push] error al revisar fichas nuevas:', e?.message);
  } finally {
    estado.trabajando = false;
  }
}

/** Se llama al prender el servidor. Con AVISOS_PUSH=apagado en el .env no manda nada. */
export function iniciarAvisosPush() {
  if (estado.iniciado || process.env.AVISOS_PUSH === 'apagado') return;
  estado.iniciado = true;
  setInterval(revisar, REVISAR_CADA_MS).unref?.();
  setTimeout(revisar, 5000).unref?.();
}
