-- CreateEnum
CREATE TYPE "Tejido" AS ENUM ('PLANO', 'PUNTO');

-- CreateEnum
CREATE TYPE "EstadoConfeccion" AS ENUM ('EN_PROCESO', 'TERMINADA');

-- AlterEnum
ALTER TYPE "Rol" ADD VALUE 'CONFECCION';

-- CreateTable
CREATE TABLE "categorias_prenda" (
    "id" SERIAL NOT NULL,
    "tejido" "Tejido" NOT NULL,
    "nombre" VARCHAR(80) NOT NULL,
    "activa" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "categorias_prenda_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "procesos_confeccion" (
    "id" SERIAL NOT NULL,
    "nombre" VARCHAR(80) NOT NULL,
    "fila_costo" VARCHAR(20) NOT NULL DEFAULT 'CONFECCION',
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "procesos_confeccion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ordenes_confeccion" (
    "id" SERIAL NOT NULL,
    "orden_trabajo_id" INTEGER NOT NULL,
    "categoria_id" INTEGER NOT NULL,
    "estado" "EstadoConfeccion" NOT NULL DEFAULT 'EN_PROCESO',
    "iniciada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "iniciada_por_id" INTEGER NOT NULL,
    "terminada_en" TIMESTAMP(3),
    "terminada_por_id" INTEGER,

    CONSTRAINT "ordenes_confeccion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sesiones_confeccion" (
    "id" SERIAL NOT NULL,
    "orden_confeccion_id" INTEGER NOT NULL,
    "proceso_id" INTEGER NOT NULL,
    "personas" INTEGER NOT NULL,
    "inicio" TIMESTAMP(3) NOT NULL,
    "fin" TIMESTAMP(3),
    "nota" VARCHAR(300),
    "usuario_id" INTEGER NOT NULL,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sesiones_confeccion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hojas_costo" (
    "id" SERIAL NOT NULL,
    "orden_trabajo_id" INTEGER NOT NULL,
    "datos" JSONB NOT NULL,
    "costo_prenda" DECIMAL(14,2) NOT NULL,
    "completa" BOOLEAN NOT NULL DEFAULT false,
    "usuario_id" INTEGER NOT NULL,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "hojas_costo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "precios_costo" (
    "tipo" VARCHAR(10) NOT NULL,
    "nombre" VARCHAR(120) NOT NULL,
    "precio" DECIMAL(14,2) NOT NULL,
    "actualizado_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "precios_costo_pkey" PRIMARY KEY ("tipo","nombre")
);

-- CreateIndex
CREATE UNIQUE INDEX "categorias_prenda_tejido_nombre_key" ON "categorias_prenda"("tejido", "nombre");

-- CreateIndex
CREATE UNIQUE INDEX "procesos_confeccion_nombre_key" ON "procesos_confeccion"("nombre");

-- CreateIndex
CREATE UNIQUE INDEX "ordenes_confeccion_orden_trabajo_id_key" ON "ordenes_confeccion"("orden_trabajo_id");

-- CreateIndex
CREATE INDEX "ordenes_confeccion_estado_idx" ON "ordenes_confeccion"("estado");

-- CreateIndex
CREATE INDEX "sesiones_confeccion_orden_confeccion_id_idx" ON "sesiones_confeccion"("orden_confeccion_id");

-- CreateIndex
CREATE INDEX "sesiones_confeccion_inicio_idx" ON "sesiones_confeccion"("inicio");

-- CreateIndex
CREATE UNIQUE INDEX "hojas_costo_orden_trabajo_id_key" ON "hojas_costo"("orden_trabajo_id");

-- AddForeignKey
ALTER TABLE "ordenes_confeccion" ADD CONSTRAINT "ordenes_confeccion_orden_trabajo_id_fkey" FOREIGN KEY ("orden_trabajo_id") REFERENCES "ordenes_trabajo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ordenes_confeccion" ADD CONSTRAINT "ordenes_confeccion_categoria_id_fkey" FOREIGN KEY ("categoria_id") REFERENCES "categorias_prenda"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ordenes_confeccion" ADD CONSTRAINT "ordenes_confeccion_iniciada_por_id_fkey" FOREIGN KEY ("iniciada_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ordenes_confeccion" ADD CONSTRAINT "ordenes_confeccion_terminada_por_id_fkey" FOREIGN KEY ("terminada_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sesiones_confeccion" ADD CONSTRAINT "sesiones_confeccion_orden_confeccion_id_fkey" FOREIGN KEY ("orden_confeccion_id") REFERENCES "ordenes_confeccion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sesiones_confeccion" ADD CONSTRAINT "sesiones_confeccion_proceso_id_fkey" FOREIGN KEY ("proceso_id") REFERENCES "procesos_confeccion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sesiones_confeccion" ADD CONSTRAINT "sesiones_confeccion_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hojas_costo" ADD CONSTRAINT "hojas_costo_orden_trabajo_id_fkey" FOREIGN KEY ("orden_trabajo_id") REFERENCES "ordenes_trabajo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hojas_costo" ADD CONSTRAINT "hojas_costo_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Para empezar: procesos y categorías más comunes (se cambian en Confección → Categorías y procesos).
INSERT INTO "procesos_confeccion" ("nombre", "fila_costo") VALUES
  ('Alistamiento', 'CONFECCION'),
  ('Confección', 'CONFECCION'),
  ('Terminación', 'TERMINACION'),
  ('Plancha', 'PLANCHA');

INSERT INTO "categorias_prenda" ("tejido", "nombre") VALUES
  ('PLANO', 'Vestidos'), ('PLANO', 'Blusas'), ('PLANO', 'Faldas'), ('PLANO', 'Shorts'),
  ('PLANO', 'Pantalones'), ('PLANO', 'Enterizos'), ('PLANO', 'Conjuntos'), ('PLANO', 'Chaquetas'),
  ('PUNTO', 'Camisetas'), ('PUNTO', 'Vestidos'), ('PUNTO', 'Buzos'), ('PUNTO', 'Leggings'),
  ('PUNTO', 'Faldas'), ('PUNTO', 'Shorts'), ('PUNTO', 'Conjuntos'), ('PUNTO', 'Pijamas');
