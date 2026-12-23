'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requerirRol } from '@/lib/auth';
import { erroresPorCampo } from '@/lib/validacion';
import { esArchivo, validarImagen, guardarImagen, eliminarImagen } from '@/lib/uploads';
import { sinPrecios } from '@/lib/trabajo';
import { ordenTrabajoSchema, edicionTallasSchema, tipoSubprocesoSchema, personasSchema, correccionSchema, autorizacionSchema } from './validation';
import {
  crearOrdenTrabajo,
  actualizarOrdenTrabajo,
  editarTallasOrden,
  iniciarOrdenTrabajo,
  anularOrdenTrabajo,
  mandarAPendientes,
  quitarAvisoCambioDiseno,
  agregarSubproceso,
  quitarSubproceso,
  trabajarEnSubproceso,
  quitarPersona,
  pausarSubproceso,
  terminarSubproceso,
  reabrirSubproceso,
  guardarNotaSubproceso,
  corregirTramo,
  finalizarOrdenTrabajo,
  imagenesDe,
  escanearRolloExtendido,
  quitarRolloExtendido,
} from './service';

// Quiénes manejan el área de corte (el usuario de Corte es el encargado de cortes).
const ROLES = ['ADMIN', 'CORTE'];

const idValido = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

function refrescar(id) {
  revalidatePath('/corte/trabajo');
  if (id) {
    revalidatePath(`/corte/trabajo/${id}`);
    revalidatePath(`/corte/trabajo/${id}/ficha`);
  }
}

async function guardar(id, formData) {
  // Crear una orden a mano solo lo hace el administrador (lo normal es que llegue de la carpeta de
  // Diseño); editar su ficha lo pueden hacer también en la sala.
  const sesion = id ? await requerirRol(...ROLES) : await requerirRol('ADMIN');
  let datos;
  try {
    datos = JSON.parse(String(formData.get('datos') ?? '{}'));
  } catch {
    return { ok: false, errores: ['No se pudieron leer los datos del formulario'] };
  }
  const r = ordenTrabajoSchema.safeParse(datos);
  if (!r.success) return { ok: false, errores: [...new Set(Object.values(erroresPorCampo(r.error)))] };
  const esAdmin = sesion.rol === 'ADMIN';

  // Imágenes: las que ya tenía la orden y no se quitaron, más las nuevas (dibujos de frente y espalda
  // y muestras de tela). Una foto nueva de frente o de espalda reemplaza la anterior.
  const previas = id ? await imagenesDe(id) : [];
  let imagenes = r.data.imagenes.filter((i) => previas.some((p) => p.url === i.url && p.tipo === i.tipo));
  const nuevas = [
    ...['frente', 'espalda'].map((tipo) => ({ tipo, archivo: formData.get(`img-${tipo}`) })),
    ...formData.getAll('img-muestra').map((archivo) => ({ tipo: 'muestra', archivo })),
  ].filter((x) => esArchivo(x.archivo));
  for (const x of nuevas) {
    // Solo JPG y PNG: así las imágenes salen también en el PDF y el Excel de la ficha.
    const malo = x.archivo.type === 'image/webp' ? 'La imagen debe ser JPG o PNG' : validarImagen(x.archivo);
    if (malo) return { ok: false, errores: [`${malo} (${x.tipo === 'muestra' ? 'muestra de tela' : `dibujo de ${x.tipo}`})`] };
  }
  const guardadas = [];
  try {
    for (const x of nuevas) guardadas.push({ url: await guardarImagen(x.archivo), tipo: x.tipo });
  } catch (e) {
    for (const g of guardadas) await eliminarImagen(g.url);
    return { ok: false, errores: [e.message] };
  }
  const reemplazadas = new Set(guardadas.filter((g) => g.tipo !== 'muestra').map((g) => g.tipo));
  imagenes = [...imagenes.filter((i) => !reemplazadas.has(i.tipo)), ...guardadas].slice(0, 12);

  const ficha = { ...r.data, imagenes, telas: esAdmin ? r.data.telas : sinPrecios(r.data).telas };
  const respuesta = id
    ? await actualizarOrdenTrabajo(id, ficha, { conPrecios: esAdmin, usuarioId: sesion.id, huella: String(formData.get('huella') ?? '') })
    : await crearOrdenTrabajo(sesion.id, ficha);
  if (!respuesta.ok) {
    for (const g of guardadas) await eliminarImagen(g.url);
    return { ok: false, errores: Object.values(respuesta.errores) };
  }
  // Las imágenes que se quitaron se borran del disco.
  for (const p of previas) if (!imagenes.some((i) => i.url === p.url)) await eliminarImagen(p.url);
  refrescar(respuesta.id);
  return { ok: true, id: respuesta.id };
}

export async function crearOrdenTrabajoAction(formData) {
  return guardar(null, formData);
}

export async function actualizarOrdenTrabajoAction(id, formData) {
  return guardar(idValido(id), formData);
}

/** Editor de tallas de la ficha técnica: [{ talla, antes, proporcion }]. */
export async function editarTallasAction(ordenId, cambios) {
  const sesion = await requerirRol(...ROLES);
  const id = idValido(ordenId);
  if (!id) return { ok: false, error: 'Orden no válida' };
  const r = edicionTallasSchema.safeParse(cambios);
  if (!r.success) return { ok: false, error: r.error.issues[0].message };
  const respuesta = await editarTallasOrden(id, r.data, sesion.id);
  refrescar(id);
  return respuesta;
}

/** El encargado de cortes inicia la orden (sale de pendientes) y se abre su detalle. */
export async function iniciarOrdenTrabajoAction(formData) {
  const sesion = await requerirRol(...ROLES);
  const id = idValido(formData.get('id'));
  if (!id) redirect('/corte/trabajo');
  const r = await iniciarOrdenTrabajo(id, sesion.id);
  refrescar(id);
  redirect(`/corte/trabajo/${id}${r.ok ? '' : '?aviso=ya-iniciada'}`);
}

export async function anularOrdenTrabajoAction(formData) {
  await requerirRol(...ROLES);
  const id = idValido(formData.get('id'));
  if (!id) redirect('/corte/trabajo');
  const r = await anularOrdenTrabajo(id);
  refrescar(id);
  redirect(r.ok ? '/corte/trabajo' : `/corte/trabajo/${id}?aviso=no-anular`);
}

export async function mandarAPendientesAction(formData) {
  await requerirRol(...ROLES);
  const id = idValido(formData.get('id'));
  if (!id) redirect('/corte/trabajo');
  await mandarAPendientes(id);
  refrescar(id);
  redirect(`/corte/trabajo/${id}`);
}

export async function quitarAvisoDisenoAction(formData) {
  await requerirRol(...ROLES);
  const id = idValido(formData.get('id'));
  if (!id) redirect('/corte/trabajo');
  await quitarAvisoCambioDiseno(id);
  refrescar(id);
  redirect(`/corte/trabajo/${id}`);
}

/**
 * Botones de un subproceso: 'trabajar' (iniciar, continuar o sumar personas: { personas }),
 * 'quitar' ({ persona }), 'pausar', 'terminar', 'reabrir' y 'nota' ({ nota }). Los que no llevan todas
 * las órdenes (Corte cenefa) también se agregan ('agregar') y, sin tiempo contado, se quitan ('sacar').
 */
export async function subprocesoAction(ordenId, tipo, accion, extra = {}) {
  await requerirRol(...ROLES);
  const id = idValido(ordenId);
  const t = tipoSubprocesoSchema.safeParse(tipo);
  if (!id || !t.success) return { ok: false, error: 'Datos no válidos' };
  let r;
  if (accion === 'trabajar') {
    const p = personasSchema.safeParse(extra.personas);
    if (!p.success) return { ok: false, error: p.error.issues[0].message };
    r = await trabajarEnSubproceso(id, t.data, p.data);
  } else if (accion === 'quitar') {
    const persona = idValido(extra.persona);
    if (!persona) return { ok: false, error: 'Persona no válida' };
    r = await quitarPersona(id, t.data, persona);
  } else if (accion === 'agregar') r = await agregarSubproceso(id, t.data);
  else if (accion === 'sacar') r = await quitarSubproceso(id, t.data);
  else if (accion === 'pausar') r = await pausarSubproceso(id, t.data);
  else if (accion === 'terminar') r = await terminarSubproceso(id, t.data);
  else if (accion === 'reabrir') r = await reabrirSubproceso(id, t.data);
  else if (accion === 'nota') r = await guardarNotaSubproceso(id, t.data, String(extra.nota ?? '').trim().slice(0, 1000));
  else return { ok: false, error: 'Acción no válida' };
  refrescar(id);
  return r;
}

// Las horas del formulario ("2026-12-11T09:30") son hora de Colombia.
const horaColombia = (v) => {
  const t = String(v ?? '').trim();
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(t) ? `${t}:00-05:00` : t;
};

/** Corrige la hora de un tiempo, con motivo. Solo el administrador (la tablet de la sala usa el usuario de Corte). */
export async function corregirTramoAction(tramoId, datos) {
  const sesion = await requerirRol('ADMIN');
  const id = idValido(tramoId);
  if (!id) return { ok: false, error: 'Tiempo no válido' };
  const r = correccionSchema.safeParse({ inicio: horaColombia(datos?.inicio), fin: horaColombia(datos?.fin), motivo: datos?.motivo });
  if (!r.success) return { ok: false, error: r.error.issues[0].message };
  const respuesta = await corregirTramo(id, r.data, sesion.id);
  if (respuesta.ok) refrescar(respuesta.ordenId);
  return respuesta;
}

/** Rollos de Extendido: 'agregar' ({ codigo }: lo escaneado) o 'quitar' ({ salidaId }: escaneado por error). */
export async function rolloExtendidoAction(ordenId, accion, extra = {}) {
  const sesion = await requerirRol(...ROLES);
  const id = idValido(ordenId);
  if (!id) return { ok: false, error: 'Orden no válida' };
  let r;
  if (accion === 'agregar') {
    let autorizacion = null;
    if (extra.autorizacion) {
      const a = autorizacionSchema.safeParse(extra.autorizacion);
      if (!a.success) return { ok: false, fueraDeOrden: true, errorAutorizacion: a.error.issues[0]?.message ?? 'Autorización no válida' };
      autorizacion = a.data;
    }
    r = await escanearRolloExtendido(id, String(extra.codigo ?? '').slice(0, 60), sesion.id, autorizacion);
  }
  else if (accion === 'quitar') {
    const salidaId = idValido(extra.salidaId);
    if (!salidaId) return { ok: false, error: 'Rollo no válido' };
    r = await quitarRolloExtendido(id, salidaId);
  } else return { ok: false, error: 'Acción no válida' };
  // Al escanear (agregar sin autorización) no se vuelve a armar la página en el servidor: eso hacía
  // esperar cada pitido. La pantalla se pone al día sola cuando termina la fila de escaneos.
  if (r.ok && (accion !== 'agregar' || extra.autorizacion)) refrescar(id);
  return r;
}

export async function finalizarOrdenTrabajoAction(ordenId) {
  const sesion = await requerirRol(...ROLES);
  const id = idValido(ordenId);
  if (!id) return { ok: false, error: 'Orden no válida' };
  const r = await finalizarOrdenTrabajo(id, sesion.id);
  refrescar(id);
  return r;
}
