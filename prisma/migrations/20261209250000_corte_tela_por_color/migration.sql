-- Prendas a cortar: cada fila de color dice de qué tela es (una de las telas de la orden).
ALTER TABLE "ordenes_corte_colores" ADD COLUMN "tela" VARCHAR(150);
