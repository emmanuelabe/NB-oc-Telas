-- La OP (orden de producción) de la orden de corte la asigna el sistema: número consecutivo.
-- Empieza después de la OP numérica más alta que ya exista (o en 1).
CREATE SEQUENCE "ordenes_corte_op_seq" START WITH 1 MINVALUE 1;
SELECT setval(
    '"ordenes_corte_op_seq"',
    COALESCE((SELECT MAX("op"::BIGINT) FROM "ordenes_corte" WHERE "op" ~ '^[0-9]{1,15}$'), 0) + 1,
    false
);
