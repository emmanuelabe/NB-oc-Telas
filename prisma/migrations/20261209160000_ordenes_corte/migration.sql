-- Órdenes de corte (hoja de tendido): encabezado, colores/tallas, trazos y tendido por tela.
CREATE TABLE "ordenes_corte" (
    "id" SERIAL NOT NULL,
    "fecha" DATE NOT NULL,
    "referencia" VARCHAR(40) NOT NULL,
    "op" VARCHAR(40) NOT NULL,
    "tela" VARCHAR(200),
    "descripcion" VARCHAR(300),
    "observaciones" TEXT,
    "lotes_diferentes" BOOLEAN NOT NULL DEFAULT false,
    "autorizado_por" VARCHAR(120),
    "cortador_id" INTEGER,
    "creado_por_id" INTEGER NOT NULL,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ordenes_corte_pkey" PRIMARY KEY ("id"),
    -- Si los lotes son diferentes, debe quedar quién autorizó el corte.
    CONSTRAINT "ordenes_corte_autorizacion_check" CHECK (NOT "lotes_diferentes" OR "autorizado_por" IS NOT NULL)
);
CREATE INDEX "ordenes_corte_op_idx" ON "ordenes_corte"("op");
ALTER TABLE "ordenes_corte" ADD CONSTRAINT "ordenes_corte_cortador_id_fkey"
    FOREIGN KEY ("cortador_id") REFERENCES "cortadores"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ordenes_corte" ADD CONSTRAINT "ordenes_corte_creado_por_id_fkey"
    FOREIGN KEY ("creado_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "ordenes_corte_colores" (
    "id" SERIAL NOT NULL,
    "orden_corte_id" INTEGER NOT NULL,
    "posicion" INTEGER NOT NULL,
    "color" VARCHAR(80) NOT NULL,
    "tallas" JSONB NOT NULL,
    "observacion" VARCHAR(300),
    CONSTRAINT "ordenes_corte_colores_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "ordenes_corte_colores" ADD CONSTRAINT "ordenes_corte_colores_orden_corte_id_fkey"
    FOREIGN KEY ("orden_corte_id") REFERENCES "ordenes_corte"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ordenes_corte_trazos" (
    "id" SERIAL NOT NULL,
    "orden_corte_id" INTEGER NOT NULL,
    "numero" INTEGER NOT NULL,
    "largo" DECIMAL(8,2),
    "espigas" VARCHAR(80),
    CONSTRAINT "ordenes_corte_trazos_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ordenes_corte_trazos_numero_check" CHECK ("numero" BETWEEN 1 AND 7),
    CONSTRAINT "ordenes_corte_trazos_largo_check" CHECK ("largo" IS NULL OR "largo" > 0)
);
CREATE UNIQUE INDEX "ordenes_corte_trazos_orden_corte_id_numero_key" ON "ordenes_corte_trazos"("orden_corte_id", "numero");
ALTER TABLE "ordenes_corte_trazos" ADD CONSTRAINT "ordenes_corte_trazos_orden_corte_id_fkey"
    FOREIGN KEY ("orden_corte_id") REFERENCES "ordenes_corte"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ordenes_corte_tendidos" (
    "id" SERIAL NOT NULL,
    "orden_corte_id" INTEGER NOT NULL,
    "posicion" INTEGER NOT NULL,
    "tela" VARCHAR(150) NOT NULL,
    "color" VARCHAR(80),
    "metros" DECIMAL(10,2) NOT NULL,
    "capas" JSONB NOT NULL,
    "retazo" DECIMAL(8,2),
    "sesgo" DECIMAL(8,2),
    CONSTRAINT "ordenes_corte_tendidos_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ordenes_corte_tendidos_metros_check" CHECK ("metros" >= 0)
);
ALTER TABLE "ordenes_corte_tendidos" ADD CONSTRAINT "ordenes_corte_tendidos_orden_corte_id_fkey"
    FOREIGN KEY ("orden_corte_id") REFERENCES "ordenes_corte"("id") ON DELETE CASCADE ON UPDATE CASCADE;
