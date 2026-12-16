'use client';

import { useState } from 'react';
import { imprimirBrotherAction } from '@/modules/etiquetas/actions';

/** Etiquetas que se ven en la página, con los datos que necesita la Brother. */
const etiquetasEnPantalla = () =>
  [...document.querySelectorAll('.hoja-etiquetas .etiqueta-qr[data-codigo]')].map((el) => ({
    codigo: el.dataset.codigo,
    tipo: el.dataset.tipo || '',
    color: el.dataset.color || '',
    lineas: JSON.parse(el.dataset.lineas || '[]'),
  }));

/**
 * Botón de imprimir. Para las etiquetas de los rollos primero pregunta dónde:
 * - Brother QL-800: las manda directo a la impresora de etiquetas (sin ventana de impresión),
 *   una etiqueta de 96 × 62 mm por corte en el rollo de 62 mm.
 * - Hoja carta: abre la ventana de impresión del navegador (varias por hoja, o PDF).
 * Con `simple` abre directo la ventana de impresión (para hojas que no son etiquetas).
 */
export default function BotonImprimir({ texto = 'Imprimir etiquetas', simple = false }) {
  const [eligiendo, setEligiendo] = useState(false);
  const [estado, setEstado] = useState(null); // { cargando } | { ok, mensaje } | { error }

  const hojaCarta = () => {
    setEligiendo(false);
    window.print();
  };

  const brother = async () => {
    setEligiendo(false);
    const etiquetas = etiquetasEnPantalla();
    if (!etiquetas.length) {
      setEstado({ error: 'No hay etiquetas para imprimir.' });
      return;
    }
    setEstado({ cargando: true });
    try {
      const r = await imprimirBrotherAction(etiquetas);
      setEstado(
        r.ok
          ? { ok: true, mensaje: `✓ ${r.cantidad} etiqueta${r.cantidad === 1 ? '' : 's'} impresa${r.cantidad === 1 ? '' : 's'} en la Brother` }
          : { error: `⚠ No se pudo imprimir. ${r.error}` },
      );
    } catch {
      setEstado({ error: '⚠ No se pudo imprimir: no hay conexión con el servidor (revisa el internet de este equipo).' });
    }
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
      <button type="button" onClick={() => setEligiendo((v) => !v)} aria-expanded={eligiendo} disabled={estado?.cargando}>
        🖨 {estado?.cargando ? 'Imprimiendo…' : texto}
      </button>
      {eligiendo && (
        <span className="opciones-imprimir">
          <button type="button" onClick={brother}>
            🏷 Brother QL-800 · etiquetas de rollos
            <small>Imprime de una vez, una etiqueta por rollo (rollo de 62 mm)</small>
          </button>
          <button type="button" className="secundario" onClick={hojaCarta}>
            📄 Hoja carta
            <small>Varias etiquetas por hoja, en la impresora normal o como PDF</small>
          </button>
        </span>
      )}
      {estado?.ok && <span className="nota">{estado.mensaje}</span>}
      {estado?.error && <span className="texto-error" role="alert">{estado.error}</span>}
    </span>
  );
}
