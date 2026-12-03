-- Historial de cambios de estado de las órdenes (con justificación).

-- CreateTable
CREATE TABLE "cambios_estado_orden" (
    "id" SERIAL NOT NULL,
    "orden_compra_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "estado_anterior" "EstadoOrden" NOT NULL,
    "estado_nuevo" "EstadoOrden" NOT NULL,
    "justificacion" TEXT,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cambios_estado_orden_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "cambios_estado_orden_orden_compra_id_idx" ON "cambios_estado_orden"("orden_compra_id");

-- AddForeignKey
ALTER TABLE "cambios_estado_orden" ADD CONSTRAINT "cambios_estado_orden_orden_compra_id_fkey" FOREIGN KEY ("orden_compra_id") REFERENCES "ordenes_compra"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cambios_estado_orden" ADD CONSTRAINT "cambios_estado_orden_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Regla: un cambio de estado siempre cambia algo.
ALTER TABLE "cambios_estado_orden" ADD CONSTRAINT "chk_cambio_estado_distinto"
    CHECK ("estado_anterior" <> "estado_nuevo");
