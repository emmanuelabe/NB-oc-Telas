-- Tendido por tela con varios rollos: cada fila de tela puede llevar varios rollos del inventario.
CREATE TABLE "ordenes_corte_tendido_rollos" (
    "id" SERIAL NOT NULL,
    "tendido_id" INTEGER NOT NULL,
    "posicion" INTEGER NOT NULL,
    "recepcion_rollo_id" INTEGER,
    "rollo_sin_oc_id" INTEGER,
    CONSTRAINT "ordenes_corte_tendido_rollos_pkey" PRIMARY KEY ("id"),
    -- Cada registro es exactamente un rollo: de pedido o sin OC.
    CONSTRAINT "ordenes_corte_tendido_rollos_un_rollo_check"
        CHECK (("recepcion_rollo_id" IS NULL) <> ("rollo_sin_oc_id" IS NULL))
);
CREATE INDEX "ordenes_corte_tendido_rollos_tendido_id_idx" ON "ordenes_corte_tendido_rollos"("tendido_id");
CREATE INDEX "ordenes_corte_tendido_rollos_recepcion_rollo_id_idx" ON "ordenes_corte_tendido_rollos"("recepcion_rollo_id");
CREATE INDEX "ordenes_corte_tendido_rollos_rollo_sin_oc_id_idx" ON "ordenes_corte_tendido_rollos"("rollo_sin_oc_id");
ALTER TABLE "ordenes_corte_tendido_rollos" ADD CONSTRAINT "ordenes_corte_tendido_rollos_tendido_id_fkey"
    FOREIGN KEY ("tendido_id") REFERENCES "ordenes_corte_tendidos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ordenes_corte_tendido_rollos" ADD CONSTRAINT "ordenes_corte_tendido_rollos_recepcion_rollo_id_fkey"
    FOREIGN KEY ("recepcion_rollo_id") REFERENCES "recepciones_rollos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ordenes_corte_tendido_rollos" ADD CONSTRAINT "ordenes_corte_tendido_rollos_rollo_sin_oc_id_fkey"
    FOREIGN KEY ("rollo_sin_oc_id") REFERENCES "rollos_sin_oc"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Los rollos que ya estaban en el tendido (un rollo por fila) pasan a la tabla nueva.
INSERT INTO "ordenes_corte_tendido_rollos" ("tendido_id", "posicion", "recepcion_rollo_id", "rollo_sin_oc_id")
SELECT "id", 1, "recepcion_rollo_id", "rollo_sin_oc_id" FROM "ordenes_corte_tendidos"
WHERE "recepcion_rollo_id" IS NOT NULL OR "rollo_sin_oc_id" IS NOT NULL;

ALTER TABLE "ordenes_corte_tendidos" DROP CONSTRAINT "ordenes_corte_tendidos_un_rollo_check";
ALTER TABLE "ordenes_corte_tendidos" DROP CONSTRAINT "ordenes_corte_tendidos_recepcion_rollo_id_fkey";
ALTER TABLE "ordenes_corte_tendidos" DROP CONSTRAINT "ordenes_corte_tendidos_rollo_sin_oc_id_fkey";
DROP INDEX "ordenes_corte_tendidos_recepcion_rollo_id_idx";
DROP INDEX "ordenes_corte_tendidos_rollo_sin_oc_id_idx";
ALTER TABLE "ordenes_corte_tendidos" DROP COLUMN "recepcion_rollo_id";
ALTER TABLE "ordenes_corte_tendidos" DROP COLUMN "rollo_sin_oc_id";
