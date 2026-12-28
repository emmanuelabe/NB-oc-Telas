'use client';

import { useState, useTransition } from 'react';
import { NOMBRE_SUBPROCESO, QUE_HACE } from '@/lib/trabajo';
import { subprocesoAction } from '@/modules/ordenes-trabajo/actions';

/** Botón del administrador de cortes para ponerle a la orden un subproceso que no llevan todas (Corte cenefa). */
export default function AgregarSubproceso({ ordenId, tipo }) {
  const [error, setError] = useState('');
  const [enviando, iniciar] = useTransition();
  const nombre = NOMBRE_SUBPROCESO[tipo];
  const agregar = () =>
    iniciar(async () => {
      setError('');
      const r = await subprocesoAction(ordenId, tipo, 'agregar');
      if (!r?.ok) setError(r?.error ?? 'No se pudo agregar');
    });
  return (
    <section className="tarjeta agregar-subproceso">
      <div>
        <h3>¿La referencia lleva {nombre.toLowerCase()}?</h3>
        <p className="nota">{QUE_HACE[tipo]}. Se agrega solo si la referencia lo necesita, y cuenta su tiempo y su personal como los demás.</p>
      </div>
      <button type="button" className="secundario" onClick={agregar} disabled={enviando}>{enviando ? 'Un momento…' : `+ Agregar ${nombre}`}</button>
      {error && <p className="texto-error nota" role="alert">{error}</p>}
    </section>
  );
}
