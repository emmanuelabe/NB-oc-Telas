-- Rollo escaneado en Extendido que no es de una tela de la ficha: queda con la autorización del
-- administrador de cortes (nombre y cédula, y el motivo si lo escribe).
ALTER TABLE "salidas_rollo" ADD COLUMN "fuera_de_orden" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "salidas_rollo" ADD COLUMN "autoriza_nombre" VARCHAR(120);
ALTER TABLE "salidas_rollo" ADD COLUMN "autoriza_cedula" VARCHAR(20);
ALTER TABLE "salidas_rollo" ADD COLUMN "autoriza_motivo" VARCHAR(300);
