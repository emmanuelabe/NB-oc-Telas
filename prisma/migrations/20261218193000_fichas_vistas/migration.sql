-- CreateTable
CREATE TABLE "fichas_vistas" (
    "usuario_id" INTEGER NOT NULL,
    "orden_trabajo_id" INTEGER NOT NULL,
    "vista_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fichas_vistas_pkey" PRIMARY KEY ("usuario_id","orden_trabajo_id")
);

-- CreateIndex
CREATE INDEX "fichas_vistas_orden_trabajo_id_idx" ON "fichas_vistas"("orden_trabajo_id");

-- AddForeignKey
ALTER TABLE "fichas_vistas" ADD CONSTRAINT "fichas_vistas_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fichas_vistas" ADD CONSTRAINT "fichas_vistas_orden_trabajo_id_fkey" FOREIGN KEY ("orden_trabajo_id") REFERENCES "ordenes_trabajo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

