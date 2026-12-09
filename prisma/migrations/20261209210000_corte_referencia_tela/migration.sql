-- La referencia de la orden de corte es la referencia de la tela (su nombre): se amplía el largo.
ALTER TABLE "ordenes_corte" ALTER COLUMN "referencia" TYPE VARCHAR(150);
