-- Nuevo estado: se recibió solo parte del pedido (unas telas sí, otras se devolvieron).
ALTER TYPE "EstadoOrden" ADD VALUE 'RECIBIDA_PARCIAL';
