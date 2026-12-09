-- Tendido por rollo: cada fila del tendido puede quedar ligada a un rollo del inventario.
ALTER TABLE "ordenes_corte_tendidos" ADD COLUMN "recepcion_rollo_id" INTEGER;
ALTER TABLE "ordenes_corte_tendidos" ADD COLUMN "rollo_sin_oc_id" INTEGER;
CREATE INDEX "ordenes_corte_tendidos_recepcion_rollo_id_idx" ON "ordenes_corte_tendidos"("recepcion_rollo_id");
CREATE INDEX "ordenes_corte_tendidos_rollo_sin_oc_id_idx" ON "ordenes_corte_tendidos"("rollo_sin_oc_id");
ALTER TABLE "ordenes_corte_tendidos" ADD CONSTRAINT "ordenes_corte_tendidos_recepcion_rollo_id_fkey"
    FOREIGN KEY ("recepcion_rollo_id") REFERENCES "recepciones_rollos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ordenes_corte_tendidos" ADD CONSTRAINT "ordenes_corte_tendidos_rollo_sin_oc_id_fkey"
    FOREIGN KEY ("rollo_sin_oc_id") REFERENCES "rollos_sin_oc"("id") ON DELETE SET NULL ON UPDATE CASCADE;
-- Una fila es de un solo rollo: de pedido o sin OC, no los dos.
ALTER TABLE "ordenes_corte_tendidos" ADD CONSTRAINT "ordenes_corte_tendidos_un_rollo_check"
    CHECK ("recepcion_rollo_id" IS NULL OR "rollo_sin_oc_id" IS NULL);
