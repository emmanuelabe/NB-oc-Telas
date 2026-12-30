'use server';

import { revalidatePath } from 'next/cache';
import { requerirRol } from '@/lib/auth';
import { categoriaSchema, inicioSchema, procesoSchema, sesionSchema } from './validation';
import * as servicio from './service';

const ROLES = ['ADMIN', 'CONFECCION'];
const idValido = (v) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);
const primerError = (r) => ({ ok: false, error: r.error.issues[0].message });
const NO_EXISTE = { ok: false, error: 'No se encontró' };

/** Hace un cambio en una referencia y pone al día sus pantallas. */
async function cambiar(ordenId, hacer) {
  const id = idValido(ordenId);
  if (!id) return NO_EXISTE;
  const r = await hacer(id);
  revalidatePath('/confeccion');
  revalidatePath(`/confeccion/${id}`);
  return r;
}

export async function iniciarConfeccionAction(ordenId, categoriaId) {
  const sesion = await requerirRol(...ROLES);
  const cat = idValido(categoriaId);
  if (!cat) return { ok: false, error: 'Escoge la categoría de la prenda' };
  return cambiar(ordenId, (id) => servicio.iniciarConfeccion(id, cat, sesion.id));
}

export async function cambiarCategoriaAction(ordenId, categoriaId) {
  await requerirRol(...ROLES);
  const cat = idValido(categoriaId);
  if (!cat) return { ok: false, error: 'Escoge la categoría de la prenda' };
  return cambiar(ordenId, (id) => servicio.cambiarCategoria(id, cat));
}

export async function iniciarSesionAction(ordenId, datos) {
  const sesion = await requerirRol(...ROLES);
  const r = inicioSchema.safeParse(datos);
  if (!r.success) return primerError(r);
  return cambiar(ordenId, (id) => servicio.iniciarSesion(id, r.data, sesion.id));
}

export async function guardarSesionAction(ordenId, sesionId, datos) {
  const sesion = await requerirRol(...ROLES);
  const r = sesionSchema.safeParse(datos);
  if (!r.success) return primerError(r);
  return cambiar(ordenId, (id) => servicio.guardarSesion(id, sesionId ? idValido(sesionId) : null, r.data, sesion.id));
}

export async function terminarSesionAction(ordenId, sesionId) {
  await requerirRol(...ROLES);
  return cambiar(ordenId, (id) => servicio.terminarSesion(id, idValido(sesionId)));
}

export async function eliminarSesionAction(ordenId, sesionId) {
  await requerirRol(...ROLES);
  const s = idValido(sesionId);
  return s ? cambiar(ordenId, (id) => servicio.eliminarSesion(id, s)) : NO_EXISTE;
}

export async function terminarConfeccionAction(ordenId) {
  const sesion = await requerirRol(...ROLES);
  return cambiar(ordenId, (id) => servicio.terminarConfeccion(id, sesion.id));
}

export async function reabrirConfeccionAction(ordenId) {
  await requerirRol('ADMIN');
  return cambiar(ordenId, (id) => servicio.reabrirConfeccion(id));
}

// ---------- Categorías y procesos ----------

async function cambiarLista(hacer) {
  const r = await hacer();
  revalidatePath('/confeccion', 'layout');
  return r?.ok === false ? r : { ok: true };
}

export async function guardarCategoriaAction(id, datos) {
  await requerirRol(...ROLES);
  const r = categoriaSchema.safeParse(datos);
  if (!r.success) return primerError(r);
  return cambiarLista(() => servicio.guardarCategoria(id ? idValido(id) : null, r.data));
}

export async function guardarProcesoAction(id, datos) {
  await requerirRol(...ROLES);
  const r = procesoSchema.safeParse(datos);
  if (!r.success) return primerError(r);
  return cambiarLista(() => servicio.guardarProceso(id ? idValido(id) : null, r.data));
}

export async function activarCategoriaAction(id, activa) {
  await requerirRol(...ROLES);
  return idValido(id) ? cambiarLista(() => servicio.activarCategoria(Number(id), Boolean(activa))) : NO_EXISTE;
}

export async function activarProcesoAction(id, activo) {
  await requerirRol(...ROLES);
  return idValido(id) ? cambiarLista(() => servicio.activarProceso(Number(id), Boolean(activo))) : NO_EXISTE;
}
