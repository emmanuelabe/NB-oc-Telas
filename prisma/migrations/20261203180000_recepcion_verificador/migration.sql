-- Recepción / verificación de pedidos por rollos y rol de verificador.

-- AlterEnum
ALTER TYPE "Rol" ADD VALUE 'VERIFICADOR';

-- CreateEnum
CREATE TYPE "ResultadoRecepcion" AS ENUM ('ACEPTADA', 'DEVUELTA');

-- CreateTable
CREATE TABLE "recepciones" (
    "id" SERIAL NOT NULL,
    "orden_compra_id" INTEGER NOT NULL,
    "verificador_id" INTEGER NOT NULL,
    "fecha_llegada" DATE NOT NULL,
    "observaciones" TEXT,

    CONSTRAINT "recepciones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recepciones_detalle" (
    "id" SERIAL NOT NULL,
    "recepcion_id" INTEGER NOT NULL,
    "orden_detalle_id" INTEGER NOT NULL,
    "resultado" "ResultadoRecepcion" NOT NULL,
    "observaciones" TEXT,

    CONSTRAINT "recepciones_detalle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recepciones_rollos" (
    "id" SERIAL NOT NULL,
    "recepcion_detalle_id" INTEGER NOT NULL,
    "numero" INTEGER NOT NULL,
    "metraje" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "recepciones_rollos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "recepciones_orden_compra_id_key" ON "recepciones"("orden_compra_id");

-- CreateIndex
CREATE INDEX "recepciones_verificador_id_idx" ON "recepciones"("verificador_id");

-- CreateIndex
CREATE UNIQUE INDEX "recepciones_detalle_orden_detalle_id_key" ON "recepciones_detalle"("orden_detalle_id");

-- CreateIndex
CREATE INDEX "recepciones_detalle_recepcion_id_idx" ON "recepciones_detalle"("recepcion_id");

-- CreateIndex
CREATE UNIQUE INDEX "recepciones_rollos_recepcion_detalle_id_numero_key" ON "recepciones_rollos"("recepcion_detalle_id", "numero");

-- AddForeignKey
ALTER TABLE "recepciones" ADD CONSTRAINT "recepciones_orden_compra_id_fkey" FOREIGN KEY ("orden_compra_id") REFERENCES "ordenes_compra"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recepciones" ADD CONSTRAINT "recepciones_verificador_id_fkey" FOREIGN KEY ("verificador_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recepciones_detalle" ADD CONSTRAINT "recepciones_detalle_recepcion_id_fkey" FOREIGN KEY ("recepcion_id") REFERENCES "recepciones"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recepciones_detalle" ADD CONSTRAINT "recepciones_detalle_orden_detalle_id_fkey" FOREIGN KEY ("orden_detalle_id") REFERENCES "ordenes_compra_detalle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recepciones_rollos" ADD CONSTRAINT "recepciones_rollos_recepcion_detalle_id_fkey" FOREIGN KEY ("recepcion_detalle_id") REFERENCES "recepciones_detalle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Regla: cada rollo con número y metros mayores que 0.
ALTER TABLE "recepciones_rollos" ADD CONSTRAINT "chk_rollo_valores"
    CHECK ("numero" > 0 AND "metraje" > 0);
