-- Salidas de rollos para corte: el cortador líder escanea el QR al sacar un rollo de bodega para
-- una orden de corte; queda "por cerrar" hasta anotar cuánto se usó (o que se gastó todo).
CREATE TABLE "salidas_rollo" (
    "id" SERIAL NOT NULL,
    "recepcion_rollo_id" INTEGER,
    "rollo_sin_oc_id" INTEGER,
    "orden_corte_id" INTEGER NOT NULL,
    "metros_antes" DECIMAL(12,2),
    "sacado_por_id" INTEGER NOT NULL,
    "sacado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "gasto_todo" BOOLEAN NOT NULL DEFAULT false,
    "metros_usados" DECIMAL(12,2),
    "metros_quedan" DECIMAL(12,2),
    "cerrado_por_id" INTEGER,
    "cerrado_en" TIMESTAMP(3),

    CONSTRAINT "salidas_rollo_pkey" PRIMARY KEY ("id"),
    -- Cada salida es de un solo rollo: de un pedido o sin orden de compra.
    CONSTRAINT "chk_salida_un_rollo" CHECK (num_nonnulls("recepcion_rollo_id", "rollo_sin_oc_id") = 1)
);

CREATE INDEX "salidas_rollo_recepcion_rollo_id_idx" ON "salidas_rollo"("recepcion_rollo_id");
CREATE INDEX "salidas_rollo_rollo_sin_oc_id_idx" ON "salidas_rollo"("rollo_sin_oc_id");
CREATE INDEX "salidas_rollo_orden_corte_id_idx" ON "salidas_rollo"("orden_corte_id");
CREATE INDEX "salidas_rollo_cerrado_en_idx" ON "salidas_rollo"("cerrado_en");

ALTER TABLE "salidas_rollo" ADD CONSTRAINT "salidas_rollo_recepcion_rollo_id_fkey" FOREIGN KEY ("recepcion_rollo_id") REFERENCES "recepciones_rollos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "salidas_rollo" ADD CONSTRAINT "salidas_rollo_rollo_sin_oc_id_fkey" FOREIGN KEY ("rollo_sin_oc_id") REFERENCES "rollos_sin_oc"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "salidas_rollo" ADD CONSTRAINT "salidas_rollo_orden_corte_id_fkey" FOREIGN KEY ("orden_corte_id") REFERENCES "ordenes_corte"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "salidas_rollo" ADD CONSTRAINT "salidas_rollo_sacado_por_id_fkey" FOREIGN KEY ("sacado_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "salidas_rollo" ADD CONSTRAINT "salidas_rollo_cerrado_por_id_fkey" FOREIGN KEY ("cerrado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
