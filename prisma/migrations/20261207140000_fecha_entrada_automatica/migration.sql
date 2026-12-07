-- La fecha de entrada (columna fecha_programada) ahora se pone sola: es el día en que el
-- pedido queda recibido (al terminar la verificación). Para los pedidos que ya estaban
-- recibidos (completos o parcialmente), se toma la fecha de llegada de su verificación.
UPDATE "ordenes_compra" oc
SET "fecha_programada" = r."fecha_llegada"
FROM "recepciones" r
WHERE r."orden_compra_id" = oc."id"
  AND oc."estado" IN ('RECIBIDA', 'RECIBIDA_PARCIAL')
  AND r."fecha_llegada" >= oc."fecha";

-- Los pedidos que no han quedado recibidos no tienen fecha de entrada (antes era una fecha
-- programada que se escribía a mano).
UPDATE "ordenes_compra"
SET "fecha_programada" = NULL
WHERE "estado" NOT IN ('RECIBIDA', 'RECIBIDA_PARCIAL');
