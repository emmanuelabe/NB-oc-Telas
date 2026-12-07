-- Escaneos de QR de rollos durante la verificación de un pedido (prueba: cuenta rollos por tela).
CREATE TABLE "escaneos_rollo" (
    "id" SERIAL NOT NULL,
    "orden_detalle_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "codigo" TEXT NOT NULL,
    "escaneado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "escaneos_rollo_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "escaneos_rollo_orden_detalle_id_idx" ON "escaneos_rollo"("orden_detalle_id");
CREATE INDEX "escaneos_rollo_usuario_id_idx" ON "escaneos_rollo"("usuario_id");

ALTER TABLE "escaneos_rollo" ADD CONSTRAINT "escaneos_rollo_orden_detalle_id_fkey" FOREIGN KEY ("orden_detalle_id") REFERENCES "ordenes_compra_detalle"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "escaneos_rollo" ADD CONSTRAINT "escaneos_rollo_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
