import { z } from 'zod';

export const cortadorSchema = z.object({
  nombre: z.string().trim().min(3, 'Escribe el nombre completo').max(120, 'El nombre es muy largo'),
  cargo: z.string().trim().min(2, 'Escribe el cargo').max(80, 'El cargo es muy largo'),
  // Documento de identidad: se guarda sin puntos, guiones ni espacios (ej. "1.023.456.789" -> "1023456789").
  documento: z.preprocess(
    (v) => String(v ?? '').replace(/[\s.\-]/g, '').toUpperCase(),
    z.string().regex(/^[0-9A-Z]{5,20}$/, 'Documento no válido: solo números (o letras para pasaporte), de 5 a 20 caracteres'),
  ),
});
