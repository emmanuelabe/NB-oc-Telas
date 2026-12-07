-- Cada rollo tiene su propio QR: al escanearlo la primera vez queda registrado (una sola vez).
ALTER TABLE "escaneos_rollo" ADD COLUMN "recepcion_rollo_id" INTEGER;
CREATE UNIQUE INDEX "escaneos_rollo_recepcion_rollo_id_key" ON "escaneos_rollo"("recepcion_rollo_id");
ALTER TABLE "escaneos_rollo" ADD CONSTRAINT "escaneos_rollo_recepcion_rollo_id_fkey" FOREIGN KEY ("recepcion_rollo_id") REFERENCES "recepciones_rollos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
