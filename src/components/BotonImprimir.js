'use client';

import { useState } from 'react';

/**
 * Abre el diálogo de impresión del navegador (también permite guardar como PDF).
 * Para las etiquetas de los rollos primero pregunta dónde imprimir: en hoja carta (varias por hoja)
 * o en la Brother QL-800 (una etiqueta de 96 × 62 mm por corte, en el rollo continuo de 62 mm).
 * Con `simple` imprime directo (para hojas que no son etiquetas).
 */
export default function BotonImprimir({ texto = 'Imprimir etiquetas', simple = false }) {
  const [eligiendo, setEligiendo] = useState(false);

  const imprimir = (brother) => {
    setEligiendo(false);
    const raiz = document.documentElement;
    raiz.classList.toggle('modo-brother', brother);
    const quitar = () => {
      raiz.classList.remove('modo-brother');
      window.removeEventListener('afterprint', quitar);
    };
    window.addEventListener('afterprint', quitar);
    window.print();
  };

  if (simple) {
    return (
      <button type="button" onClick={() => window.print()}>
        🖨 {texto}
      </button>
    );
  }

  return (
    <span className="boton-imprimir">
      <button type="button" onClick={() => setEligiendo((v) => !v)} aria-expanded={eligiendo}>
        🖨 {texto}
      </button>
      {eligiendo && (
        <span className="opciones-imprimir">
          <button type="button" onClick={() => imprimir(true)}>
            🏷 Brother QL-800 · etiquetas de rollos
            <small>Una etiqueta por corte, en el rollo continuo de 62 mm</small>
          </button>
          <button type="button" className="secundario" onClick={() => imprimir(false)}>
            📄 Hoja carta
            <small>Varias etiquetas por hoja, en la impresora normal o como PDF</small>
          </button>
        </span>
      )}
    </span>
  );
}
