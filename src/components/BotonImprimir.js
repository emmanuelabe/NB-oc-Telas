'use client';

/** Abre el diálogo de impresión del navegador (también permite guardar como PDF). */
export default function BotonImprimir({ texto = 'Imprimir etiquetas' }) {
  return (
    <button type="button" onClick={() => window.print()}>
      🖨 {texto}
    </button>
  );
}
