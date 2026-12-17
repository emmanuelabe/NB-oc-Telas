-- Órdenes de trabajo leídas de los Excel de Diseño (carpeta FICHAS de Trazos3).
-- HISTORICA: OP vieja cargada de una vez; se busca e imprime pero no sale en pendientes.
ALTER TYPE "EstadoOrdenTrabajo" ADD VALUE IF NOT EXISTS 'HISTORICA';

ALTER TABLE "ordenes_trabajo" ADD COLUMN "archivo_hash" VARCHAR(64);
ALTER TABLE "ordenes_trabajo" ADD COLUMN "advertencias" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "ordenes_trabajo" ADD COLUMN "cambio_diseno_en" TIMESTAMP(3);

CREATE INDEX "ordenes_trabajo_archivo_idx" ON "ordenes_trabajo"("archivo");
