-- AlterTable
ALTER TABLE "ordenes_trabajo" ADD COLUMN     "aviso_push_en" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "push_suscripciones" (
    "id" SERIAL NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" VARCHAR(200) NOT NULL,
    "auth" VARCHAR(100) NOT NULL,
    "equipo" VARCHAR(300),
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "push_suscripciones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ajustes" (
    "clave" VARCHAR(60) NOT NULL,
    "valor" TEXT NOT NULL,

    CONSTRAINT "ajustes_pkey" PRIMARY KEY ("clave")
);

-- CreateIndex
CREATE UNIQUE INDEX "push_suscripciones_endpoint_key" ON "push_suscripciones"("endpoint");

-- CreateIndex
CREATE INDEX "push_suscripciones_usuario_id_idx" ON "push_suscripciones"("usuario_id");

-- AddForeignKey
ALTER TABLE "push_suscripciones" ADD CONSTRAINT "push_suscripciones_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

