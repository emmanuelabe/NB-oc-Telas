'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requerirRol } from '@/lib/auth';
import { leerCodigoQr } from '@/lib/reglas';
import { consultarRollo, sacarRollo, cerrarSalida } from './service';

// Quiénes manejan el área de corte (el cortador líder entra con el rol "Administrador de corte").
const ROLES = ['ADMIN', 'CORTE'];

const idPositivo = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

/** "12,5" o "12.5" -> 12.5; vacío -> null; texto que no es número -> NaN. */
const metros = (v) => {
  const t = String(v ?? '').trim().replace(',', '.');
  if (!t) return null;
  return Number(t);
};

function refrescar(ordenCorteId) {
  revalidatePath('/corte/rollos');
  revalidatePath('/corte/ordenes');
  if (ordenCorteId) revalidatePath(`/corte/ordenes/${ordenCorteId}`);
  revalidatePath('/inventario');
  revalidatePath('/telas');
}

/**
 * Un rollo solo se saca escaneando su QR (cámara o pistola): se acepta únicamente el texto del QR
 * de la etiqueta ("NB-ROLLO:12" o "NB-SOC:3"), no el código corto que se puede escribir (R-00012).
 */
function leerQrDeRollo(codigo) {
  const texto = String(codigo ?? '').trim();
  const q = leerCodigoQr(texto);
  if (q?.rolloId) return { tipo: 'R', id: q.rolloId };
  if (q?.rolloSinOcId) return { tipo: 'SOC', id: q.rolloSinOcId };
  if (q && (q.ordenDetalleId || q.telaId || q.tipo)) return { error: 'Ese es el QR de la tela, no el del rollo. Escanea la etiqueta del rollo.' };
  return { error: texto ? 'Eso no es el QR de un rollo. Escanea la etiqueta del rollo con la cámara o la pistola.' : 'Escanea el QR del rollo.' };
}

/** Lee el QR escaneado y devuelve la información del rollo (no guarda nada). */
export async function consultarRolloAction(codigo, ordenCorteId) {
  await requerirRol(...ROLES);
  const leido = leerQrDeRollo(codigo);
  if (leido.error) return { rollo: null, error: leido.error, avisos: [] };
  return consultarRollo(leido.tipo, leido.id, idPositivo(ordenCorteId));
}

const sacarSchema = z.object({
  ordenCorteId: z.number({ invalid_type_error: 'Escoge la orden de corte' }).int().positive('Escoge la orden de corte'),
});

/** Saca el rollo de bodega para una orden de corte (queda por cerrar). Recibe el QR escaneado. */
export async function sacarRolloAction(datos) {
  const sesion = await requerirRol(...ROLES);
  const leido = leerQrDeRollo(datos?.codigo);
  if (leido.error) return { ok: false, error: leido.error };
  const r = sacarSchema.safeParse({ ordenCorteId: idPositivo(datos?.ordenCorteId) });
  if (!r.success) return { ok: false, error: r.error.issues[0]?.message ?? 'Datos no válidos' };
  const res = await sacarRollo(sesion.id, { tipo: leido.tipo, id: leido.id, ordenCorteId: r.data.ordenCorteId });
  if (res.ok) refrescar(r.data.ordenCorteId);
  return res;
}

/** Cierra una salida (formulario de "Rollos por cerrar"). */
export async function cerrarSalidaAction(_estadoPrevio, formData) {
  const sesion = await requerirRol(...ROLES);
  const salidaId = idPositivo(formData.get('salidaId'));
  if (!salidaId) return { ok: false, error: 'No se encontró esa salida.' };
  const gastoTodo = formData.get('modo') === 'todo';
  const usados = metros(formData.get('metrosUsados'));
  const quedan = metros(formData.get('metrosQuedan'));
  if (!gastoTodo) {
    if (Number.isNaN(usados) || (usados !== null && usados <= 0)) return { ok: false, error: 'Los metros usados deben ser un número mayor que 0.' };
    if (Number.isNaN(quedan) || (quedan !== null && quedan < 0)) return { ok: false, error: 'Los metros que quedan deben ser un número de 0 en adelante.' };
  }
  const res = await cerrarSalida(sesion.id, { salidaId, gastoTodo, metrosUsados: usados, metrosQuedan: quedan });
  if (res.ok) refrescar(idPositivo(formData.get('ordenCorteId')));
  return res;
}
