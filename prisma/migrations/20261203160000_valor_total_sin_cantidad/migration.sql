-- Cambio solicitado: quitar "cantidad (rollos)" del detalle y agregar
-- "valor total a pagar" digitado a mano en la orden de compra.

-- 1. Quitar la cantidad del detalle (primero su regla, luego la columna).
ALTER TABLE "ordenes_compra_detalle" DROP CONSTRAINT IF EXISTS "chk_detalle_valores";
ALTER TABLE "ordenes_compra_detalle" DROP COLUMN "cantidad";
ALTER TABLE "ordenes_compra_detalle" ADD CONSTRAINT "chk_detalle_valores"
    CHECK ("metraje" > 0 AND "precio_unitario" >= 0);

-- 2. Agregar el valor total a pagar. Las órdenes que ya existan quedan en 0
--    (se pueden corregir después); las nuevas siempre lo exigen.
ALTER TABLE "ordenes_compra" ADD COLUMN "valor_total" DECIMAL(14,2) NOT NULL DEFAULT 0;
ALTER TABLE "ordenes_compra" ALTER COLUMN "valor_total" DROP DEFAULT;
ALTER TABLE "ordenes_compra" ADD CONSTRAINT "chk_orden_valor_total" CHECK ("valor_total" >= 0);
