-- CreateTable
CREATE TABLE "cambios_ficha" (
    "id" SERIAL NOT NULL,
    "orden_trabajo_id" INTEGER NOT NULL,
    "origen" VARCHAR(20) NOT NULL,
    "usuario_id" INTEGER,
    "cambios" JSONB NOT NULL,
    "aplicado" BOOLEAN NOT NULL DEFAULT true,
    "revisado" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cambios_ficha_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "cambios_ficha_orden_trabajo_id_idx" ON "cambios_ficha"("orden_trabajo_id");

-- AddForeignKey
ALTER TABLE "cambios_ficha" ADD CONSTRAINT "cambios_ficha_orden_trabajo_id_fkey" FOREIGN KEY ("orden_trabajo_id") REFERENCES "ordenes_trabajo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cambios_ficha" ADD CONSTRAINT "cambios_ficha_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
