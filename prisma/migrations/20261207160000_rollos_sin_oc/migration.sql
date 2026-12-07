-- Rollos con QR solicitado sin orden de compra (caso excepcional), con su propio ID.
CREATE TABLE "rollos_sin_oc" (
    "id" SERIAL NOT NULL,
    "tela_id" INTEGER NOT NULL,
    "metraje" DECIMAL(12,2),
    "observacion" VARCHAR(300),
    "solicitado_por_id" INTEGER NOT NULL,
    "solicitado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rollos_sin_oc_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "rollos_sin_oc_metraje_check" CHECK ("metraje" IS NULL OR "metraje" > 0)
);
CREATE INDEX "rollos_sin_oc_tela_id_idx" ON "rollos_sin_oc"("tela_id");
CREATE INDEX "rollos_sin_oc_solicitado_por_id_idx" ON "rollos_sin_oc"("solicitado_por_id");
ALTER TABLE "rollos_sin_oc" ADD CONSTRAINT "rollos_sin_oc_tela_id_fkey" FOREIGN KEY ("tela_id") REFERENCES "telas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "rollos_sin_oc" ADD CONSTRAINT "rollos_sin_oc_solicitado_por_id_fkey" FOREIGN KEY ("solicitado_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- El registro (escaneo) puede ser de un rollo sin OC: uno solo por rollo.
ALTER TABLE "escaneos_rollo" ADD COLUMN "rollo_sin_oc_id" INTEGER;
CREATE UNIQUE INDEX "escaneos_rollo_rollo_sin_oc_id_key" ON "escaneos_rollo"("rollo_sin_oc_id");
ALTER TABLE "escaneos_rollo" ADD CONSTRAINT "escaneos_rollo_rollo_sin_oc_id_fkey" FOREIGN KEY ("rollo_sin_oc_id") REFERENCES "rollos_sin_oc"("id") ON DELETE CASCADE ON UPDATE CASCADE;
