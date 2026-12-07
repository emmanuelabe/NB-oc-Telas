-- Composición y ancho (en metros) de cada tela de la orden de compra. Ambos opcionales.
ALTER TABLE "ordenes_compra_detalle" ADD COLUMN "composicion" VARCHAR(200);
ALTER TABLE "ordenes_compra_detalle" ADD COLUMN "ancho" DECIMAL(6,2);
ALTER TABLE "ordenes_compra_detalle" ADD CONSTRAINT "ordenes_compra_detalle_ancho_check" CHECK ("ancho" IS NULL OR ("ancho" > 0 AND "ancho" <= 10));
