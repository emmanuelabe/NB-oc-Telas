-- Las impresiones de etiquetas pasan a ser solicitudes: se guardan pendientes y el PC de la Brother
-- las imprime en orden de llegada.
CREATE TYPE "EstadoImpresion" AS ENUM ('PENDIENTE', 'IMPRIMIENDO', 'IMPRESA', 'ERROR');

ALTER TABLE "impresiones_etiquetas"
    ADD COLUMN "etiquetas" JSONB,
    ADD COLUMN "estado" "EstadoImpresion" NOT NULL DEFAULT 'PENDIENTE',
    ADD COLUMN "intentos" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "terminada_en" TIMESTAMP(3);

-- Las que ya estaban (impresas directo) quedan como impresas o con error.
UPDATE "impresiones_etiquetas"
SET "estado" = CASE WHEN "ok" THEN 'IMPRESA'::"EstadoImpresion" ELSE 'ERROR'::"EstadoImpresion" END,
    "intentos" = 1,
    "terminada_en" = "fecha";

ALTER TABLE "impresiones_etiquetas" DROP COLUMN "ok";

CREATE INDEX "impresiones_etiquetas_estado_idx" ON "impresiones_etiquetas"("estado");
