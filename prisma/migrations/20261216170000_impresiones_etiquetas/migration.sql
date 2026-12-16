-- Historial de impresiones de etiquetas en la Brother (y sus errores).
CREATE TABLE "impresiones_etiquetas" (
    "id" SERIAL NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "equipo" VARCHAR(80) NOT NULL,
    "impresora" VARCHAR(80) NOT NULL,
    "cantidad" INTEGER NOT NULL,
    "codigos" TEXT NOT NULL,
    "ordenes" VARCHAR(200),
    "ok" BOOLEAN NOT NULL,
    "motivo" TEXT,
    "detalle" TEXT,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "impresiones_etiquetas_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "impresiones_etiquetas_fecha_idx" ON "impresiones_etiquetas"("fecha");

ALTER TABLE "impresiones_etiquetas" ADD CONSTRAINT "impresiones_etiquetas_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
