-- Fecha y hora exactas (automáticas) en que se registró la llegada del pedido.
ALTER TABLE "recepciones" ADD COLUMN "registrada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Para las verificaciones que ya existían, usar la hora del cambio de estado que generó la verificación.
UPDATE "recepciones" r
   SET "registrada_en" = c."primera"
  FROM (
        SELECT "orden_compra_id", MIN("fecha") AS "primera"
          FROM "cambios_estado_orden"
         WHERE "justificacion" LIKE 'Verificación de llegada%'
         GROUP BY "orden_compra_id"
       ) c
 WHERE c."orden_compra_id" = r."orden_compra_id";
