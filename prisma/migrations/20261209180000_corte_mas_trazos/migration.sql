-- Una orden de corte puede tener más trazos (antes máximo 7, ahora hasta 30).
ALTER TABLE "ordenes_corte_trazos" DROP CONSTRAINT "ordenes_corte_trazos_numero_check";
ALTER TABLE "ordenes_corte_trazos" ADD CONSTRAINT "ordenes_corte_trazos_numero_check" CHECK ("numero" BETWEEN 1 AND 30);
