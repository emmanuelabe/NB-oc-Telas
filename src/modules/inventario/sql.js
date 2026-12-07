// Regla en SQL de qué telas de un pedido verificado entran al inventario
// (la misma que entraAInventario en src/lib/reglas.js). Usa los alias oc (orden) y rd (recepción de la tela).
import { Prisma } from '@prisma/client';

export const SE_QUEDA = Prisma.sql`(oc.estado = 'RECIBIDA' OR (oc.estado IN ('RECIBIDA_PARCIAL', 'POR_VERIFICAR') AND rd.resultado = 'ACEPTADA'))`;
