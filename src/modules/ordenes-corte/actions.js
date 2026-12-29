'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requerirRol } from '@/lib/auth';
import { erroresPorCampo } from '@/lib/validacion';
import { TALLAS_CORTE } from '@/lib/corte';
import { ordenCorteSchema } from './validation';
import {
  crearOrdenCorte,
  actualizarOrdenCorte,
  eliminarOrdenCorte,
  obtenerOrdenCorte,
  hojaCerrada,
  iniciarTemporizador,
  pararTemporizador,
  reiniciarTemporizador,
} from './service';

// Quiénes manejan el área de corte.
const ROLES = ['ADMIN', 'CORTE'];

const lleno = (v) => v !== null && v !== undefined && String(v).trim() !== '';

/** Lee el JSON del formulario y quita las filas que quedaron vacías. */
function leer(formData) {
  let datos;
  try {
    datos = JSON.parse(String(formData.get('datos') ?? '{}'));
  } catch {
    return null;
  }
  datos.colores = (datos.colores ?? []).filter(
    (c) => lleno(c.color) || lleno(c.observacion) || TALLAS_CORTE.some((t) => lleno(c.tallas?.[t])),
  );
  // Una fila del tendido que solo tiene la tela (llegó de la ficha y no se tendió) también está vacía.
  datos.tendidos = (datos.tendidos ?? []).filter(
    (t) =>
      (t.rollos ?? []).length > 0 || (t.capas ?? []).some(lleno) || [t.metros, t.retazo, t.sesgo, t.extendidosReal, t.diferenciaReal].some(lleno),
  );
  return datos;
}

/** Mensajes legibles: "Color 2: …", "Tela 1: …", "Trazo 3: …". */
function mensajes(error) {
  const porCampo = erroresPorCampo(error);
  return Object.entries(porCampo).map(([campo, msg]) => {
    const [lista, i] = campo.split('.');
    const nombre = { colores: 'Color', tendidos: 'Tela', trazos: 'Trazo' }[lista];
    return nombre && i !== undefined ? `${nombre} ${Number(i) + 1}: ${msg}` : msg;
  });
}

async function guardar(id, formData) {
  const sesion = await requerirRol(...ROLES);
  const datos = leer(formData);
  if (!datos) return { ok: false, errores: ['No se pudieron leer los datos del formulario'] };
  const resultado = ordenCorteSchema.safeParse(datos);
  if (!resultado.success) return { ok: false, errores: [...new Set(mensajes(resultado.error))] };
  const respuesta = id ? await actualizarOrdenCorte(id, resultado.data, sesion.id) : await crearOrdenCorte(sesion.id, resultado.data);
  if (!respuesta.ok) return { ok: false, errores: Object.values(respuesta.errores) };
  revalidatePath('/corte/ordenes');
  revalidatePath(`/corte/ordenes/${respuesta.id}`);
  // Los rollos que se usaron cambian sus metros en el inventario.
  revalidatePath('/telas');
  // La hoja de cierre de una orden de trabajo se ve en su detalle.
  const ordenTrabajoId = resultado.data.ordenTrabajoId;
  if (ordenTrabajoId) {
    revalidatePath('/corte/trabajo');
    revalidatePath(`/corte/trabajo/${ordenTrabajoId}`);
    revalidatePath(`/corte/trabajo/${ordenTrabajoId}/ficha`);
  }
  return { ok: true, id: respuesta.id, ordenTrabajoId };
}

export async function crearOrdenCorteAction(formData) {
  return guardar(null, formData);
}

export async function actualizarOrdenCorteAction(id, formData) {
  return guardar(Number(id), formData);
}

export async function eliminarOrdenCorteAction(formData) {
  await requerirRol(...ROLES);
  const id = Number(formData.get('id'));
  let destino = '/corte/trabajo';
  if (Number.isInteger(id) && id > 0) {
    // Después de eliminarla se vuelve a su orden de trabajo (para llenarla de nuevo).
    const ordenTrabajoId = (await obtenerOrdenCorte(id))?.ordenTrabajo?.id;
    // Los rollos de la orden vuelven a bodega como estaban; si alguno ya se usó en otra orden, no se borra.
    const r = await eliminarOrdenCorte(id);
    if (!r.ok) redirect(`/corte/ordenes/${id}?aviso=no-eliminar`);
    revalidatePath('/telas');
    revalidatePath('/corte/trabajo', 'layout');
    if (ordenTrabajoId) destino = `/corte/trabajo/${ordenTrabajoId}`;
  }
  redirect(destino);
}

/** Temporizador del corte desde la vista de la orden: 'iniciar', 'parar' o 'reiniciar'. */
export async function temporizadorAction(id, accion) {
  await requerirRol(...ROLES);
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) return;
  if (await hojaCerrada(await obtenerOrdenCorte(n))) return;
  if (accion === 'iniciar') await iniciarTemporizador(n);
  else if (accion === 'parar') await pararTemporizador(n);
  else if (accion === 'reiniciar') await reiniciarTemporizador(n);
  revalidatePath(`/corte/ordenes/${n}`);
  revalidatePath('/corte/ordenes');
}
