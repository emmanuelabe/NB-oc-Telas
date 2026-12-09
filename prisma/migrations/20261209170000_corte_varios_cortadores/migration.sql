-- Una orden de corte puede tener varios cortadores.
CREATE TABLE "ordenes_corte_cortadores" (
    "orden_corte_id" INTEGER NOT NULL,
    "cortador_id" INTEGER NOT NULL,
    CONSTRAINT "ordenes_corte_cortadores_pkey" PRIMARY KEY ("orden_corte_id", "cortador_id")
);
ALTER TABLE "ordenes_corte_cortadores" ADD CONSTRAINT "ordenes_corte_cortadores_orden_corte_id_fkey"
    FOREIGN KEY ("orden_corte_id") REFERENCES "ordenes_corte"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ordenes_corte_cortadores" ADD CONSTRAINT "ordenes_corte_cortadores_cortador_id_fkey"
    FOREIGN KEY ("cortador_id") REFERENCES "cortadores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- El cortador que ya tuviera una orden pasa a la tabla nueva.
INSERT INTO "ordenes_corte_cortadores" ("orden_corte_id", "cortador_id")
SELECT "id", "cortador_id" FROM "ordenes_corte" WHERE "cortador_id" IS NOT NULL;

ALTER TABLE "ordenes_corte" DROP CONSTRAINT "ordenes_corte_cortador_id_fkey";
ALTER TABLE "ordenes_corte" DROP COLUMN "cortador_id";
