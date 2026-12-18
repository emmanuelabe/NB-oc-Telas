-- Inventario de telas del Drive: datos de la tela, ubicación de cada rollo y movimientos por tela (sin QR).
-- CreateEnum
CREATE TYPE "MaterialTela" AS ENUM ('PLANO', 'PUNTO', 'INDIGO');

-- CreateEnum
CREATE TYPE "TipoMovimientoTela" AS ENUM ('ENTRADA', 'SALIDA_CORTE', 'MUESTRA', 'REPOSICION', 'DEVOLUCION', 'AJUSTE');

-- CreateEnum
CREATE TYPE "OrigenMovimiento" AS ENUM ('DRIVE', 'APP');

-- AlterTable
ALTER TABLE "recepciones_rollos" ADD COLUMN     "ubicacion" VARCHAR(60);

-- AlterTable
ALTER TABLE "rollos_sin_oc" ADD COLUMN     "ubicacion" VARCHAR(60);

-- AlterTable
ALTER TABLE "telas" ADD COLUMN     "material" "MaterialTela",
ADD COLUMN     "subtipo" VARCHAR(80),
ADD COLUMN     "uso" VARCHAR(200);

-- CreateTable
CREATE TABLE "movimientos_tela" (
    "id" SERIAL NOT NULL,
    "tela_id" INTEGER NOT NULL,
    "tipo" "TipoMovimientoTela" NOT NULL,
    "metros" DECIMAL(12,2) NOT NULL,
    "fecha" DATE NOT NULL,
    "op" VARCHAR(30),
    "factura" VARCHAR(60),
    "rollos" INTEGER,
    "metros_por_rollo" VARCHAR(400),
    "ubicacion" VARCHAR(60),
    "precio_metro" DECIMAL(14,2),
    "fecha_lote" DATE,
    "anio_lote" INTEGER,
    "uso" VARCHAR(200),
    "motivo" VARCHAR(300),
    "origen" "OrigenMovimiento" NOT NULL DEFAULT 'APP',
    "fila_drive" INTEGER,
    "usuario_id" INTEGER,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "movimientos_tela_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "movimientos_tela_tela_id_idx" ON "movimientos_tela"("tela_id");

-- CreateIndex
CREATE INDEX "movimientos_tela_tipo_idx" ON "movimientos_tela"("tipo");

-- CreateIndex
CREATE INDEX "movimientos_tela_fecha_idx" ON "movimientos_tela"("fecha");

-- CreateIndex
CREATE INDEX "movimientos_tela_op_idx" ON "movimientos_tela"("op");

-- AddForeignKey
ALTER TABLE "movimientos_tela" ADD CONSTRAINT "movimientos_tela_tela_id_fkey" FOREIGN KEY ("tela_id") REFERENCES "telas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_tela" ADD CONSTRAINT "movimientos_tela_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
