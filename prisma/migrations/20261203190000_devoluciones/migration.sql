-- Devoluciones con motivo y razones; se quitan las observaciones por tela.

-- CreateEnum
CREATE TYPE "MotivoDevolucion" AS ENUM ('FUERA_TOLERANCIA', 'DEFECTOS', 'COLOR', 'REFERENCIA', 'NO_LLEGO', 'OTRO');

-- AlterTable
ALTER TABLE "recepciones_detalle" ADD COLUMN "motivo_devolucion" "MotivoDevolucion";
ALTER TABLE "recepciones_detalle" ADD COLUMN "detalle_devolucion" TEXT;

-- Conservar lo que ya estaba escrito en las devoluciones existentes.
UPDATE "recepciones_detalle"
   SET "motivo_devolucion" = 'OTRO', "detalle_devolucion" = "observaciones"
 WHERE "resultado" = 'DEVUELTA';

ALTER TABLE "recepciones_detalle" DROP COLUMN "observaciones";

-- CreateIndex
CREATE INDEX "recepciones_detalle_resultado_idx" ON "recepciones_detalle"("resultado");

-- Regla: toda devolución tiene motivo; lo aceptado no.
ALTER TABLE "recepciones_detalle" ADD CONSTRAINT "chk_devolucion_motivo"
    CHECK (("resultado" = 'DEVUELTA') = ("motivo_devolucion" IS NOT NULL));
