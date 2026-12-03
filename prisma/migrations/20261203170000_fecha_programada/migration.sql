-- Agrega la fecha programada (para cuándo está programada la orden).
-- Es opcional en la base para no afectar las órdenes que ya existen;
-- el formulario la exige en todas las órdenes nuevas.
ALTER TABLE "ordenes_compra" ADD COLUMN "fecha_programada" DATE;

-- La fecha programada no puede ser anterior a la fecha de la orden.
ALTER TABLE "ordenes_compra" ADD CONSTRAINT "chk_orden_fecha_programada"
    CHECK ("fecha_programada" IS NULL OR "fecha_programada" >= "fecha");

CREATE INDEX "ordenes_compra_fecha_programada_idx" ON "ordenes_compra"("fecha_programada");
