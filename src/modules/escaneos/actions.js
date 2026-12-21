'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requerirRol } from '@/lib/auth';
import { leerNumero } from '@/lib/numeros';
import { headers } from 'next/headers';
import { registrarEscaneo, quitarEscaneo, ultimosEscaneos, solicitarRollosSinOc, listarRollosSinOc, siguienteIdRolloSinOc } from './service';
import { qrSinOcSvg, barrasSinOcSvg } from '@/lib/qr';
import { idRolloSinOc } from '@/lib/formato';
import { obtenerTela } from '@/modules/telas/service';
import { etiquetaSinOc, ubicacionDeTela } from './etiquetas-sin-oc';
import { saldosPorTela } from '@/modules/movimientos-tela/service';
import { validarEtiquetas, IMPRESORA_ETIQUETAS } from '@/modules/etiquetas/brother';
import { crearSolicitud } from '@/modules/etiquetas/historial';
import { despertarColaImpresion } from '@/modules/etiquetas/cola';

const aId = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

/** Guarda un escaneo y devuelve los últimos escaneos. */
export async function registrarEscaneoAction(codigo) {
  const sesion = await requerirRol('ADMIN', 'USUARIO', 'VERIFICADOR');
  try {
    // Sin revalidatePath: haría que el servidor volviera a armar la página en cada escaneo (lento).
    // Las páginas de inventario se leen siempre frescas de la base, así que no hace falta.
    const respuesta = await registrarEscaneo(sesion.id, codigo);
    return { ...respuesta, recientes: await ultimosEscaneos() };
  } catch (error) {
    console.error('Error al registrar el escaneo:', error);
    return { ok: false, error: 'No se pudo guardar el escaneo. Intenta de nuevo.' };
  }
}

/** Escáner del administrador de corte: solo muestra la información del QR (no registra rollos). */
export async function consultarEscaneoAction(codigo) {
  const sesion = await requerirRol('CORTE', 'ADMIN');
  try {
    return { ...(await registrarEscaneo(sesion.id, codigo, { soloConsulta: true })), recientes: [] };
  } catch (error) {
    console.error('Error al consultar el escaneo:', error);
    return { ok: false, error: 'No se pudo leer el código. Intenta de nuevo.' };
  }
}

/** Quita un escaneo hecho por error. */
export async function quitarEscaneoAction(escaneoId) {
  await requerirRol('ADMIN', 'USUARIO', 'VERIFICADOR');
  const id = aId(escaneoId);
  if (!id) return { ok: false, error: 'Datos no válidos' };
  const respuesta = await quitarEscaneo(id);
  if (respuesta.ok) revalidatePath('/telas');
  return { ...respuesta, recientes: await ultimosEscaneos() };
}

const esquemaSinOc = z.object({
  cantidad: z.coerce
    .number({ invalid_type_error: 'Escribe cuántos rollos' })
    .int('La cantidad debe ser un número entero')
    .min(1, 'Mínimo 1 rollo')
    .max(50, 'Máximo 50 rollos a la vez'),
  // Un metraje por rollo (cada uno opcional), en el mismo orden de los rollos.
  metrajes: z.array(
    z.preprocess(
      leerNumero,
      z
        .number({ invalid_type_error: 'El metraje debe ser un número' })
        .positive('El metraje debe ser mayor que 0')
        .max(100000, 'El metraje es muy grande')
        .nullable(),
    ),
  ),
  observacion: z.string().trim().max(300, 'El motivo es muy largo').optional().default(''),
  // Tela que no estaba en el saldo sin QR (llegó ahora): primero entra a ese saldo.
  esNueva: z.boolean(),
});

/** Solicita QR de rollos sin orden de compra para una tela y lleva a imprimirlos. */
/**
 * Vista previa de los stickers que se van a solicitar e imprimir (antes de confirmar): QR, código de
 * barras y datos de cada rollo, con el ID que van a recibir.
 */
export async function vistaPreviaSinOcAction(telaId, cantidad, metrajes = []) {
  await requerirRol('ADMIN', 'USUARIO', 'VERIFICADOR');
  const id = aId(telaId);
  const n = Math.min(Math.max(parseInt(cantidad, 10) || 0, 0), 50);
  if (!id || !n) return [];
  const tela = await obtenerTela(id);
  if (!tela) return [];
  const [primero, saldos] = await Promise.all([siguienteIdRolloSinOc(), saldosPorTela([id])]);
  return Promise.all(
    Array.from({ length: n }, async (_, i) => {
      const rolloId = primero + i;
      const m = leerNumero(metrajes[i]);
      const e = etiquetaSinOc(tela, { codigo: idRolloSinOc(rolloId), metraje: m > 0 ? m : null }, ubicacionDeTela(saldos, id));
      return { ...e, svg: await qrSinOcSvg(rolloId), barras: barrasSinOcSvg(rolloId) };
    }),
  );
}

export async function solicitarRollosSinOcAction(telaId, _estadoAnterior, formData) {
  const sesion = await requerirRol('ADMIN', 'USUARIO', 'VERIFICADOR');
  const id = aId(telaId);
  if (!id) return { error: 'Tela no válida' };
  const datos = esquemaSinOc.safeParse({
    cantidad: formData.get('cantidad'),
    metrajes: formData.getAll('metraje'),
    observacion: formData.get('observacion') ?? '',
    esNueva: formData.get('origen') === 'nueva',
  });
  if (!datos.success) {
    const problema = datos.error.issues[0];
    const rollo = problema.path[0] === 'metrajes' ? `Rollo ${Number(problema.path[1]) + 1}: ` : '';
    return { error: rollo + problema.message };
  }
  const respuesta = await solicitarRollosSinOc(id, sesion.id, datos.data);
  if (!respuesta.ok) return { error: respuesta.error };

  // En hoja carta / PDF (otra impresora): no se manda a la Brother; la página abre la ventana de
  // impresión del navegador con los stickers nuevos.
  if (formData.get('destino') === 'hoja') {
    revalidatePath(`/telas/${id}/sin-oc`);
    redirect(`/telas/${id}/sin-oc?nuevos=${respuesta.ids.join(',')}&hoja=1`);
  }

  // Un solo paso: los stickers de los rollos nuevos se mandan de una vez a la Brother (cola de
  // impresión). Si eso falla, los rollos ya quedaron creados y se pueden imprimir con el botón.
  let impresion = '';
  try {
    const tela = await obtenerTela(id);
    const nuevos = new Set(respuesta.ids);
    const rollos = (await listarRollosSinOc(id)).filter((r) => nuevos.has(r.id)).sort((a, b) => a.id - b.id);
    const ubicacion = ubicacionDeTela(await saldosPorTela([id]), id);
    const etiquetas = validarEtiquetas(rollos.map((r) => etiquetaSinOc(tela, r, ubicacion)));
    const agente = (await headers()).get('user-agent') || '';
    const solicitud = await crearSolicitud({ usuarioId: sesion.id, agente, impresora: IMPRESORA_ETIQUETAS, etiquetas });
    despertarColaImpresion();
    revalidatePath('/impresiones');
    impresion = `&impresion=${solicitud}`;
  } catch (e) {
    console.error('[QR sin OC] no se pudo mandar a la Brother:', e?.message);
    impresion = '&impresion=error';
  }
  revalidatePath(`/telas/${id}/sin-oc`);
  redirect(`/telas/${id}/sin-oc?nuevos=${respuesta.ids.join(',')}${impresion}`);
}
