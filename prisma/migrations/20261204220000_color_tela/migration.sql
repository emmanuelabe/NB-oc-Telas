-- La referencia ya no es el color: se separa el color en su propio campo.
-- Lo que estaba en "referencia" (ej. AZUL) pasa a "color" (Azul) y la referencia queda
-- igual al nombre de la tela en mayúscula (ej. JACQUARD).
-- Desde ahora una tela se identifica por referencia + color.
ALTER TABLE "telas" ADD COLUMN "color" VARCHAR(60);

-- La referencia deja de ser única sola (varias telas JACQUARD, una por color).
DROP INDEX IF EXISTS "telas_referencia_key";

UPDATE "telas"
SET "color" = INITCAP(LOWER(TRIM("referencia"))),
    "referencia" = UPPER(TRIM("nombre"));

CREATE INDEX "telas_referencia_idx" ON "telas"("referencia");
-- Única por referencia + color (sin color cuenta como un valor más).
CREATE UNIQUE INDEX "telas_referencia_color_key" ON "telas"("referencia", COALESCE("color", ''));
