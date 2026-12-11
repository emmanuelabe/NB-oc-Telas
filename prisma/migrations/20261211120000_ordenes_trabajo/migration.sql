-- Órdenes de trabajo de Corte (ficha técnica de Diseño), sus 4 subprocesos (Trazo, Extendido,
-- Corte y Tiqueteo), los tramos de tiempo de cada persona y las correcciones de hora con motivo.
-- La hoja de corte (ordenes_corte) queda unida a la orden de trabajo con que se cierra.

-- CreateEnum
CREATE TYPE "EstadoOrdenTrabajo" AS ENUM ('PENDIENTE', 'EN_PROCESO', 'FINALIZADA', 'ANULADA');

-- CreateEnum
CREATE TYPE "TipoSubproceso" AS ENUM ('TRAZO', 'EXTENDIDO', 'CORTE', 'TIQUETEO');

-- AlterTable
ALTER TABLE "ordenes_corte" ADD COLUMN     "orden_trabajo_id" INTEGER;

-- CreateTable
CREATE TABLE "ordenes_trabajo" (
    "id" SERIAL NOT NULL,
    "op" VARCHAR(40) NOT NULL,
    "referencia" VARCHAR(60) NOT NULL,
    "fecha" DATE,
    "molde" VARCHAR(60),
    "plu" VARCHAR(60),
    "descripcion" VARCHAR(1000),
    "lavado" VARCHAR(500),
    "hilos" VARCHAR(500),
    "procesos" VARCHAR(500),
    "marquilla" VARCHAR(300),
    "especificaciones" TEXT,
    "insumos" JSONB NOT NULL DEFAULT '[]',
    "tallas" JSONB NOT NULL DEFAULT '[]',
    "telas" JSONB NOT NULL DEFAULT '[]',
    "imagenes" JSONB NOT NULL DEFAULT '[]',
    "origen" VARCHAR(20) NOT NULL DEFAULT 'MANUAL',
    "archivo" VARCHAR(400),
    "archivo_modificado" TIMESTAMP(3),
    "estado" "EstadoOrdenTrabajo" NOT NULL DEFAULT 'PENDIENTE',
    "iniciada_en" TIMESTAMP(3),
    "iniciada_por_id" INTEGER,
    "finalizada_en" TIMESTAMP(3),
    "finalizada_por_id" INTEGER,
    "creado_por_id" INTEGER,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ordenes_trabajo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subprocesos_orden" (
    "id" SERIAL NOT NULL,
    "orden_trabajo_id" INTEGER NOT NULL,
    "tipo" "TipoSubproceso" NOT NULL,
    "iniciado_en" TIMESTAMP(3),
    "terminado_en" TIMESTAMP(3),
    "nota" VARCHAR(1000),

    CONSTRAINT "subprocesos_orden_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tramos_trabajo" (
    "id" SERIAL NOT NULL,
    "subproceso_id" INTEGER NOT NULL,
    "cortador_id" INTEGER NOT NULL,
    "inicio" TIMESTAMP(3) NOT NULL,
    "fin" TIMESTAMP(3),
    "cierre" VARCHAR(20),

    CONSTRAINT "tramos_trabajo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "correcciones_tramo" (
    "id" SERIAL NOT NULL,
    "tramo_id" INTEGER NOT NULL,
    "inicio_antes" TIMESTAMP(3) NOT NULL,
    "fin_antes" TIMESTAMP(3),
    "inicio_nuevo" TIMESTAMP(3) NOT NULL,
    "fin_nuevo" TIMESTAMP(3),
    "motivo" VARCHAR(300) NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "correcciones_tramo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ordenes_trabajo_estado_idx" ON "ordenes_trabajo"("estado");

-- CreateIndex
CREATE INDEX "ordenes_trabajo_referencia_idx" ON "ordenes_trabajo"("referencia");

-- CreateIndex
CREATE UNIQUE INDEX "ordenes_trabajo_op_referencia_key" ON "ordenes_trabajo"("op", "referencia");

-- CreateIndex
CREATE UNIQUE INDEX "subprocesos_orden_orden_trabajo_id_tipo_key" ON "subprocesos_orden"("orden_trabajo_id", "tipo");

-- CreateIndex
CREATE INDEX "tramos_trabajo_subproceso_id_idx" ON "tramos_trabajo"("subproceso_id");

-- CreateIndex
CREATE INDEX "tramos_trabajo_cortador_id_fin_idx" ON "tramos_trabajo"("cortador_id", "fin");

-- CreateIndex
CREATE INDEX "correcciones_tramo_tramo_id_idx" ON "correcciones_tramo"("tramo_id");

-- CreateIndex
CREATE UNIQUE INDEX "ordenes_corte_orden_trabajo_id_key" ON "ordenes_corte"("orden_trabajo_id");

-- AddForeignKey
ALTER TABLE "ordenes_corte" ADD CONSTRAINT "ordenes_corte_orden_trabajo_id_fkey" FOREIGN KEY ("orden_trabajo_id") REFERENCES "ordenes_trabajo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ordenes_trabajo" ADD CONSTRAINT "ordenes_trabajo_iniciada_por_id_fkey" FOREIGN KEY ("iniciada_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ordenes_trabajo" ADD CONSTRAINT "ordenes_trabajo_finalizada_por_id_fkey" FOREIGN KEY ("finalizada_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ordenes_trabajo" ADD CONSTRAINT "ordenes_trabajo_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subprocesos_orden" ADD CONSTRAINT "subprocesos_orden_orden_trabajo_id_fkey" FOREIGN KEY ("orden_trabajo_id") REFERENCES "ordenes_trabajo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tramos_trabajo" ADD CONSTRAINT "tramos_trabajo_subproceso_id_fkey" FOREIGN KEY ("subproceso_id") REFERENCES "subprocesos_orden"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tramos_trabajo" ADD CONSTRAINT "tramos_trabajo_cortador_id_fkey" FOREIGN KEY ("cortador_id") REFERENCES "cortadores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "correcciones_tramo" ADD CONSTRAINT "correcciones_tramo_tramo_id_fkey" FOREIGN KEY ("tramo_id") REFERENCES "tramos_trabajo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "correcciones_tramo" ADD CONSTRAINT "correcciones_tramo_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
