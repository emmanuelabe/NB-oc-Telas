-- Subproceso "Corte cenefa": solo lo llevan las órdenes a las que el administrador de cortes se lo agrega.
ALTER TYPE "TipoSubproceso" ADD VALUE 'CORTE_CENEFA' BEFORE 'TIQUETEO';

-- Metros extendidos y sobrante (negativo) o faltante (positivo) escritos a mano en la hoja de corte.
-- Vacíos = los que calcula la app.
ALTER TABLE "ordenes_corte_tendidos" ADD COLUMN "extendidos_real" DECIMAL(10,2),
ADD COLUMN "diferencia_real" DECIMAL(10,2);
