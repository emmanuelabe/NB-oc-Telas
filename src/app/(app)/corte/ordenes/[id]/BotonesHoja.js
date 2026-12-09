'use client';

/** Botones de la hoja: imprimir y eliminar (con confirmación). */
export default function BotonesHoja({ id, eliminar }) {
  return (
    <div className="no-imprimir" style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
      <button type="button" className="secundario" onClick={() => window.print()}>🖨 Imprimir</button>
      <form
        action={eliminar}
        onSubmit={(e) => {
          if (!window.confirm('¿Eliminar esta orden de corte? No se puede deshacer.')) e.preventDefault();
        }}
      >
        <input type="hidden" name="id" value={id} />
        <button type="submit" className="peligro">Eliminar</button>
      </form>
    </div>
  );
}
