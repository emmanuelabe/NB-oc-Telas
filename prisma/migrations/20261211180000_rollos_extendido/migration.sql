-- Rollos escaneados en Extendido: el rollo sale de bodega para la orden de trabajo (queda "en corte")
-- antes de que exista su hoja de corte. Al guardar la hoja, la salida queda también con la hoja.

-- AlterTable
ALTER TABLE "salidas_rollo" ADD COLUMN     "orden_trabajo_id" INTEGER,
ALTER COLUMN "orden_corte_id" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "salidas_rollo_orden_trabajo_id_idx" ON "salidas_rollo"("orden_trabajo_id");

-- AddForeignKey
ALTER TABLE "salidas_rollo" ADD CONSTRAINT "salidas_rollo_orden_trabajo_id_fkey" FOREIGN KEY ("orden_trabajo_id") REFERENCES "ordenes_trabajo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
