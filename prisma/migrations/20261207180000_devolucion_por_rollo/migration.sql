-- Devolución por rollo y parcialidad en la verificación.
ALTER TABLE "recepciones_rollos" ADD COLUMN "devuelto" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "recepciones_rollos" ADD COLUMN "motivo_devolucion" VARCHAR(300);
ALTER TABLE "recepciones_detalle" ADD COLUMN "justificacion_parcial" TEXT;
