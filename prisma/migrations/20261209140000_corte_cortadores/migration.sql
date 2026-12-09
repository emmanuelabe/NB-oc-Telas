-- Área de corte: rol de administrador de corte y registro de cortadores.
ALTER TYPE "Rol" ADD VALUE 'CORTE';

CREATE TABLE "cortadores" (
    "id" SERIAL NOT NULL,
    "nombre" VARCHAR(120) NOT NULL,
    "cargo" VARCHAR(80) NOT NULL,
    "documento" VARCHAR(20) NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "cortadores_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "cortadores_documento_key" ON "cortadores"("documento");
