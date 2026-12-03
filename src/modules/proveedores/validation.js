import { z } from 'zod';
import { textoOpcional } from '@/lib/validacion';

export const proveedorSchema = z
  .object({
    nombre: z.string({ required_error: 'El nombre es obligatorio' }).trim().min(2, 'El nombre es obligatorio').max(150),
    telefono: textoOpcional(z.string().regex(/^[0-9+()\s-]{7,20}$/, 'Teléfono no válido')),
    correo: textoOpcional(z.string().email('Correo no válido').max(150)),
  })
  .refine((d) => d.telefono || d.correo, {
    message: 'Ingresa al menos un medio de contacto: teléfono o correo',
    path: ['contacto'],
  });
