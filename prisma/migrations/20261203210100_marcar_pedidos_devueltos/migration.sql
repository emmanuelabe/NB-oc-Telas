-- Pedidos ya verificados en los que TODAS las telas se devolvieron pasan a DEVUELTA.

-- Dejarlo en el historial (a nombre de quien verificó).
INSERT INTO "cambios_estado_orden" ("orden_compra_id", "usuario_id", "estado_anterior", "estado_nuevo", "justificacion")
SELECT o."id", r."verificador_id", o."estado", 'DEVUELTA',
       'Ajuste automático: todas las telas del pedido fueron devueltas en la verificación'
  FROM "ordenes_compra" o
  JOIN "recepciones" r ON r."orden_compra_id" = o."id"
 WHERE o."estado" <> 'DEVUELTA'
   AND NOT EXISTS (
       SELECT 1 FROM "recepciones_detalle" d
        WHERE d."recepcion_id" = r."id" AND d."resultado" = 'ACEPTADA'
   );

UPDATE "ordenes_compra" o
   SET "estado" = 'DEVUELTA'
  FROM "recepciones" r
 WHERE r."orden_compra_id" = o."id"
   AND o."estado" <> 'DEVUELTA'
   AND NOT EXISTS (
       SELECT 1 FROM "recepciones_detalle" d
        WHERE d."recepcion_id" = r."id" AND d."resultado" = 'ACEPTADA'
   );
