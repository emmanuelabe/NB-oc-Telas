-- Aviso instantáneo al agente de impresión: cada vez que una solicitud queda PENDIENTE (nueva o
-- reintentada) la base avisa por el canal "impresion_etiquetas", y el agente la imprime de una vez
-- en lugar de esperar a su siguiente revisión.
CREATE OR REPLACE FUNCTION avisar_impresion_etiquetas() RETURNS trigger AS $$
BEGIN
  PERFORM pg_notify('impresion_etiquetas', NEW.id::text);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS aviso_impresion_etiquetas ON "impresiones_etiquetas";
CREATE TRIGGER aviso_impresion_etiquetas
  AFTER INSERT OR UPDATE OF estado ON "impresiones_etiquetas"
  FOR EACH ROW WHEN (NEW.estado = 'PENDIENTE')
  EXECUTE FUNCTION avisar_impresion_etiquetas();
