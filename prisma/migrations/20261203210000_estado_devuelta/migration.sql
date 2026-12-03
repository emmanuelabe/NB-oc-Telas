-- Nuevo estado final: el pedido completo fue devuelto al proveedor.
-- (Va en su propia migración: PostgreSQL no permite usar un valor nuevo de enum
--  en la misma transacción en que se crea.)
ALTER TYPE "EstadoOrden" ADD VALUE 'DEVUELTA';
