'use server';

import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { requerirAdmin } from '@/lib/auth';
import { esFechaValida } from '@/lib/formato';
import { idValido } from '@/lib/numeros';
import { esArchivo, guardarImagen, validarImagen } from '@/lib/uploads';
import { APORTES, AREAS } from '@/lib/costos';
import { guardarHojaCosto, guardarParametros } from './service';

const MAXIMO = 999_999_999;
const dinero = z.number().min(0, 'No puede haber valores negativos').max(MAXIMO, 'Hay un valor demasiado grande').nullable();
const porcentaje = z.number().min(0).max(100, 'Los porcentajes van de 0 a 100');
const primerError = (r) => ({ ok: false, error: r.error.issues[0].message });

const parametrosSchema = z.object({
  auxilio: dinero,
  dotacion: dinero,
  horasSemana: z.number({ invalid_type_error: 'Escribe las horas por semana' }).min(1, 'Escribe las horas por semana').max(60, 'Revisa las horas por semana'),
  aprovechamiento: z.number().min(1, 'El tiempo aprovechado va de 1 a 100').max(100, 'El tiempo aprovechado va de 1 a 100').nullable(),
  aportes: z.object(Object.fromEntries(Object.keys(APORTES).map((k) => [k, porcentaje]))),
  areas: z.object(
    Object.fromEntries(
      Object.keys(AREAS).map((a) => [
        a,
        z.object({
          salario: dinero,
          personas: z.number().int('Las personas van en número entero').min(1, 'Las personas deben ser 1 o más').max(2000).nullable(),
          gastos: z.array(z.object({ nombre: z.string().trim().min(1, 'Un gasto no tiene nombre').max(80), valor: dinero })).max(40),
        }),
      ]),
    ),
  ),
});

export async function guardarParametrosAction(datos) {
  await requerirAdmin();
  const r = parametrosSchema.safeParse(datos);
  if (!r.success) return primerError(r);
  await guardarParametros(r.data);
  revalidatePath('/costos', 'layout');
  return { ok: true };
}

const texto = (max) => z.string().trim().max(max, 'Hay un texto demasiado largo');
const fila = { codigo: texto(40).default(''), consumo: z.number().min(0, 'No puede haber consumos negativos').max(MAXIMO).nullable(), precio: dinero, nota: texto(300).default('') };
const hojaSchema = z.object({
  fecha: z.string().refine(esFechaValida, 'Escribe la fecha'),
  segmento: texto(80),
  categoria: texto(80),
  unidades: z.number().int().min(0).max(MAXIMO).nullable(),
  materiaPrima: z.array(z.object({ ...fila, descripcion: texto(200).min(1, 'Una tela no tiene nombre'), ancho: texto(30) })).max(40),
  insumos: z.array(z.object({ ...fila, descripcion: texto(200).min(1, 'Un insumo no tiene nombre') })).max(80),
  procesos: z.array(z.object({ ...fila, tipo: texto(80).min(1, 'Un proceso no tiene nombre'), clave: texto(20).default(''), proveedor: texto(80), descripcion: texto(200), porTiempo: z.boolean() })).max(40),
  minutoIncompleto: z.boolean(),
  foto: z.string().regex(/^\/api\/uploads\/[a-f0-9-]{36}\.(jpg|png|webp)$/).nullable().default(null),
  base: z.array(z.object({ que: z.string().max(200), consumo: z.number().nullable(), precio: z.number().nullable() })).max(100).nullable().default(null),
});
const SECCION = { materiaPrima: 'Materia prima', insumos: 'Insumos', procesos: 'Procesos' };

export async function guardarHojaCostoAction(ordenId, datos) {
  const sesion = await requerirAdmin();
  const r = hojaSchema.safeParse(datos);
  if (!r.success) {
    const { message, path } = r.error.issues[0];
    return { ok: false, error: SECCION[path[0]] && Number.isInteger(path[1]) ? `${SECCION[path[0]]}, fila ${path[1] + 1}: ${message}` : message };
  }
  const id = idValido(ordenId);
  if (!id) return { ok: false, error: 'No se encontró la orden' };
  const respuesta = await guardarHojaCosto(id, r.data, sesion.id);
  revalidatePath('/costos');
  revalidatePath(`/costos/${id}`);
  return respuesta;
}

/** Guarda la foto de la prenda y devuelve su dirección; queda en la hoja cuando se guarda la hoja. */
export async function subirFotoHojaAction(formData) {
  await requerirAdmin();
  const foto = formData.get('foto');
  if (!esArchivo(foto)) return { ok: false, error: 'Escoge una foto' };
  const mal = validarImagen(foto);
  if (mal) return { ok: false, error: mal };
  return { ok: true, url: await guardarImagen(foto) };
}
