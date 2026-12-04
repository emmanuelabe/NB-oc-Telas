-- Telas deshabilitadas: siguen en el catálogo pero no se pueden usar en nuevas órdenes.
ALTER TABLE "telas" ADD COLUMN "activa" BOOLEAN NOT NULL DEFAULT true;
