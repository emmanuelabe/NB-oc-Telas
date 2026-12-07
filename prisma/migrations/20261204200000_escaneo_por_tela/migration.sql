-- Los escaneos de rollos se guardan por tela (entran directo al inventario) y ya no
-- necesitan estar unidos a un pedido.
ALTER TABLE "escaneos_rollo" ADD COLUMN "tela_id" INTEGER;

-- Escaneos que ya existían: toman la tela de la línea del pedido.
UPDATE "escaneos_rollo" e SET "tela_id" = d."tela_id"
FROM "ordenes_compra_detalle" d
WHERE d."id" = e."orden_detalle_id";

ALTER TABLE "escaneos_rollo" ALTER COLUMN "tela_id" SET NOT NULL;
ALTER TABLE "escaneos_rollo" ALTER COLUMN "orden_detalle_id" DROP NOT NULL;

CREATE INDEX "escaneos_rollo_tela_id_idx" ON "escaneos_rollo"("tela_id");
ALTER TABLE "escaneos_rollo" ADD CONSTRAINT "escaneos_rollo_tela_id_fkey" FOREIGN KEY ("tela_id") REFERENCES "telas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
