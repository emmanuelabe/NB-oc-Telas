'use client';

import { useState, useTransition } from 'react';
import { finalizarOrdenTrabajoAction } from '@/modules/ordenes-trabajo/actions';

/** Botón para finalizar la orden de trabajo (con confirmación). */
export function BotonFinalizar({ ordenId, listo }) {
  const [error, setError] = useState('');
  const [enviando, iniciar] = useTransition();
  const finalizar = () => {
    if (!window.confirm('¿Finalizar la orden de trabajo? Se cierra todo el ciclo y ya no se pueden cambiar sus tiempos.')) return;
    setError('');
    iniciar(async () => {
      const r = await finalizarOrdenTrabajoAction(ordenId);
      if (!r?.ok) setError(r?.error ?? 'No se pudo finalizar');
    });
  };
  return (
    <div>
      <button type="button" className="grande" onClick={finalizar} disabled={enviando || !listo}>
        {enviando ? 'Finalizando…' : '✓ Finalizar orden de trabajo'}
      </button>
      {error && <p className="texto-error nota" role="alert">{error}</p>}
    </div>
  );
}

/** Botón para anular una orden pendiente (con confirmación). */
export function BotonAnular({ ordenId, anular }) {
  return (
    <form
      action={anular}
      onSubmit={(e) => {
        if (!window.confirm('¿Anular esta orden de trabajo? Sale de pendientes y no se puede iniciar.')) e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={ordenId} />
      <button type="submit" className="peligro">Anular</button>
    </form>
  );
}
