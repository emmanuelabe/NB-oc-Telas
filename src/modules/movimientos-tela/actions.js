'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requerirRol } from '@/lib/auth';
import { erroresPorCampo, textoOpcional } from '@/lib/validacion';
import { aFechaDB, esFechaValida } from '@/lib/formato';
import { TIPOS_MOVIMIENTO, ROLES_CON_PRECIOS, registrarMovimiento, actualizarDatosTela, cambiarUbicacionRollo } from './service';

/** "1.234,5" o "1234.5" → 1234.5 */
const aNumero = (v) => {
  const t = String(v ?? '').trim().replace(/\s/g, '');
  if (!t) return undefined;
  const limpio = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  const n = Number(limpio);
  return Number.isFinite(n) ? n : NaN;
};

const movimientoSchema = z.object({
  telaId: z.coerce.number().int().positive(),
  tipo: z.enum(Object.keys(TIPOS_MOVIMIENTO), { errorMap: () => ({ message: 'Escoge el tipo de movimiento' }) }),
  metros: z.preprocess(aNumero, z.number({ required_error: 'Escribe los metros', invalid_type_error: 'Metros no válidos' })
    .refine((n) => n !== 0, 'Los metros no pueden ser 0')
    .refine((n) => Math.abs(n) <= 100000, 'Son demasiados metros')),
  sentido: z.enum(['sumar', 'restar']).optional(),
  fecha: z.preprocess((v) => (v ? String(v) : undefined), z.string().refine(esFechaValida, 'Fecha no válida').optional()),
  op: textoOpcional(z.string().max(30, 'La OP es muy larga')),
  factura: textoOpcional(z.string().max(60, 'La factura es muy larga')),
  ubicacion: textoOpcional(z.string().max(60, 'La ubicación es muy larga')),
  motivo: textoOpcional(z.string().max(300, 'El motivo es muy largo')),
  rollos: z.preprocess((v) => (v === '' || v == null ? undefined : Number(v)), z.number().int().min(1).max(999).optional()),
  metrosPorRollo: textoOpcional(z.string().max(400)),
  precioMetro: z.preprocess(aNumero, z.number({ invalid_type_error: 'Precio no válido' }).min(0).optional()),
});

/** Registra un movimiento de tela sin QR. Cada tipo tiene sus roles (ver TIPOS_MOVIMIENTO). */
export async function registrarMovimientoAction(_previo, formData) {
  const sesion = await requerirRol('ADMIN', 'USUARIO', 'CORTE');
  const valores = Object.fromEntries([...formData.entries()].filter(([, v]) => typeof v === 'string'));
  const r = movimientoSchema.safeParse(valores);
  if (!r.success) return { ok: false, errores: erroresPorCampo(r.error), valores };
  const d = r.data;
  const tipo = TIPOS_MOVIMIENTO[d.tipo];
  if (!tipo.roles.includes(sesion.rol)) return { ok: false, errores: { tipo: 'Tu perfil no puede registrar este movimiento' }, valores };
  if (tipo.pideOp && !d.op) return { ok: false, errores: { op: 'Escribe la OP' }, valores };
  if (tipo.pideMotivo && !d.motivo) return { ok: false, errores: { motivo: 'Escribe el motivo' }, valores };
  if (d.tipo === 'AJUSTE' && !d.sentido) return { ok: false, errores: { sentido: 'Escoge si suma o resta' }, valores };

  const vePrecios = ROLES_CON_PRECIOS.includes(sesion.rol);
  const metros = d.tipo === 'AJUSTE' ? (d.sentido === 'restar' ? -1 : 1) * Math.abs(d.metros) : Math.abs(d.metros);
  try {
    const res = await registrarMovimiento(
      {
        telaId: d.telaId,
        tipo: d.tipo,
        metros,
        fecha: d.fecha ? aFechaDB(d.fecha) : undefined,
        op: d.op,
        factura: vePrecios ? d.factura : null,
        ubicacion: d.ubicacion,
        motivo: d.motivo,
        rollos: d.tipo === 'ENTRADA' ? d.rollos : undefined,
        metrosPorRollo: d.tipo === 'ENTRADA' ? d.metrosPorRollo : null,
        // Solo Compras y Admin digitan precios.
        precioMetro: vePrecios && d.precioMetro !== undefined ? d.precioMetro : null,
      },
      sesion.id,
    );
    if (!res.ok) return { ok: false, errores: { general: res.error }, valores };
  } catch (e) {
    console.error('Error al registrar el movimiento de tela:', e);
    return { ok: false, errores: { general: 'No se pudo guardar el movimiento. Intenta de nuevo.' }, valores };
  }
  revalidatePath('/telas');
  revalidatePath('/reportes/inventario');
  return { ok: true, mensaje: `Movimiento registrado (${tipo.texto.toLowerCase()})`, valores: {} };
}

const datosSchema = z.object({
  material: z.preprocess((v) => (v ? v : null), z.enum(['PLANO', 'PUNTO', 'INDIGO']).nullable()),
  subtipo: textoOpcional(z.string().max(80, 'El subtipo es muy largo').transform((s) => s.toUpperCase())),
  uso: textoOpcional(z.string().max(200, 'El uso es muy largo').transform((s) => s.toUpperCase())),
});

/** Cambia material, subtipo y uso de una tela. Solo Administrador y Compras. */
export async function actualizarDatosTelaAction(id, _previo, formData) {
  await requerirRol(...ROLES_CON_PRECIOS);
  const valores = { material: formData.get('material'), subtipo: formData.get('subtipo'), uso: formData.get('uso') };
  const r = datosSchema.safeParse(valores);
  if (!r.success) return { ok: false, errores: erroresPorCampo(r.error) };
  await actualizarDatosTela(Number(id), r.data);
  revalidatePath('/telas');
  return { ok: true, mensaje: 'Datos guardados' };
}

/** Cambia la ubicación en bodega de un rollo con QR. Administrador, Compras y Recepción. */
export async function cambiarUbicacionRolloAction(ref, _previo, formData) {
  await requerirRol('ADMIN', 'USUARIO', 'VERIFICADOR');
  const ubicacion = String(formData.get('ubicacion') ?? '').trim().toUpperCase().slice(0, 60) || null;
  await cambiarUbicacionRollo(ref, ubicacion);
  revalidatePath('/telas');
  return { ok: true, mensaje: 'Ubicación guardada' };
}
