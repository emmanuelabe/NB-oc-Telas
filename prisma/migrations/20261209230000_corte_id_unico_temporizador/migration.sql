-- Orden de corte: la OP + la referencia son un ID único, y se guarda el temporizador del corte.

-- Si ya hubiera órdenes repetidas (misma OP y referencia), a las repetidas se les agrega su número
-- a la OP para que no choquen (ej. 11954 -> 11954-7). La más antigua queda igual.
UPDATE "ordenes_corte" o
SET "op" = LEFT(o."op" || '-' || o."id", 40)
WHERE EXISTS (
    SELECT 1 FROM "ordenes_corte" x
    WHERE x."op" = o."op" AND x."referencia" = o."referencia" AND x."id" < o."id"
);

CREATE UNIQUE INDEX "ordenes_corte_op_referencia_key" ON "ordenes_corte"("op", "referencia");

ALTER TABLE "ordenes_corte" ADD COLUMN "tiempo_segundos" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ordenes_corte" ADD COLUMN "cronometro_desde" TIMESTAMP(3);
ALTER TABLE "ordenes_corte" ADD CONSTRAINT "ordenes_corte_tiempo_check" CHECK ("tiempo_segundos" >= 0);
