'use client';

/** Botones de la hoja: imprimir el reporte, descargarlo en PDF o en Excel, y eliminar (con confirmación; no sale si la hoja ya está llena). */
export default function BotonesHoja({ id, eliminar }) {
  return (
    <div className="no-imprimir" style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
      <button type="button" className="secundario" onClick={() => window.print()}>🖨 Imprimir reporte</button>
      <a href={`/corte/ordenes/${id}/descargar?formato=pdf`} className="boton secundario" download>⬇ Descargar PDF</a>
      <a href={`/corte/ordenes/${id}/descargar?formato=excel`} className="boton secundario" download>⬇ Descargar Excel</a>
      {eliminar && <form
        action={eliminar}
        onSubmit={(e) => {
          if (!window.confirm('¿Eliminar esta orden de corte? Sus rollos vuelven a bodega con los metros que tenían antes. No se puede deshacer.')) e.preventDefault();
        }}
      >
        <input type="hidden" name="id" value={id} />
        <button type="submit" className="peligro">Eliminar</button>
      </form>}
    </div>
  );
}
