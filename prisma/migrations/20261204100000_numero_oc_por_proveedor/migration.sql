-- Número de OC por proveedor: prefijo del proveedor + consecutivo propio (ej.: FAT-0001).

-- 1. Prefijo de cada proveedor (primeros 3 caracteres del nombre, sin tildes, en mayúsculas).
--    Si dos proveedores dan el mismo prefijo, al segundo se le agrega un número (FAT, FAT2...).
ALTER TABLE "proveedores" ADD COLUMN "prefijo" TEXT;

WITH base AS (
  SELECT "id",
         UPPER(LEFT(REGEXP_REPLACE(
           TRANSLATE("nombre", 'áéíóúÁÉÍÓÚñÑüÜ', 'aeiouAEIOUnNuU'), '[^A-Za-z0-9]', '', 'g'), 3)) AS "letras"
    FROM "proveedores"
), base2 AS (
  -- Si el nombre no da al menos 2 caracteres, se usa "PRV".
  SELECT "id", CASE WHEN LENGTH("letras") >= 2 THEN "letras" ELSE 'PRV' END AS "pref" FROM base
), numerados AS (
  SELECT "id", "pref", ROW_NUMBER() OVER (PARTITION BY "pref" ORDER BY "id") AS "n" FROM base2
)
UPDATE "proveedores" p
   SET "prefijo" = CASE WHEN n."n" = 1 THEN n."pref" ELSE n."pref" || n."n" END
  FROM numerados n
 WHERE n."id" = p."id";

ALTER TABLE "proveedores" ALTER COLUMN "prefijo" SET NOT NULL;
CREATE UNIQUE INDEX "proveedores_prefijo_key" ON "proveedores"("prefijo");
ALTER TABLE "proveedores" ADD CONSTRAINT "chk_proveedor_prefijo" CHECK ("prefijo" ~ '^[A-Z0-9]{2,6}$');

-- 2. Consecutivo por proveedor y número de la OC.
ALTER TABLE "ordenes_compra" ADD COLUMN "consecutivo" INTEGER;
ALTER TABLE "ordenes_compra" ADD COLUMN "numero" TEXT;

WITH numeradas AS (
  SELECT o."id", ROW_NUMBER() OVER (PARTITION BY o."proveedor_id" ORDER BY o."id") AS "n"
    FROM "ordenes_compra" o
)
UPDATE "ordenes_compra" o
   SET "consecutivo" = n."n",
       "numero" = p."prefijo" || '-' || LPAD(n."n"::TEXT, 4, '0')
  FROM numeradas n, "proveedores" p
 WHERE n."id" = o."id" AND p."id" = o."proveedor_id";

ALTER TABLE "ordenes_compra" ALTER COLUMN "consecutivo" SET NOT NULL;
ALTER TABLE "ordenes_compra" ALTER COLUMN "numero" SET NOT NULL;
CREATE UNIQUE INDEX "ordenes_compra_numero_key" ON "ordenes_compra"("numero");
CREATE UNIQUE INDEX "ordenes_compra_proveedor_id_consecutivo_key" ON "ordenes_compra"("proveedor_id", "consecutivo");
