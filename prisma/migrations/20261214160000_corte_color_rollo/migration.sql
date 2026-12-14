-- Prendas por color y talla: una fila por cada rollo escaneado, con el código del rollo.
ALTER TABLE "ordenes_corte_colores" ADD COLUMN "rollo" VARCHAR(20);
