-- Correcciones hechas a una orden de compra pendiente: qué cambió, quién y cuándo.
CREATE TABLE "ediciones_orden_compra" (
    "id" SERIAL NOT NULL,
    "orden_compra_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "cambios" TEXT NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ediciones_orden_compra_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ediciones_orden_compra_orden_compra_id_idx" ON "ediciones_orden_compra"("orden_compra_id");

ALTER TABLE "ediciones_orden_compra" ADD CONSTRAINT "ediciones_orden_compra_orden_compra_id_fkey" FOREIGN KEY ("orden_compra_id") REFERENCES "ordenes_compra"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ediciones_orden_compra" ADD CONSTRAINT "ediciones_orden_compra_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
