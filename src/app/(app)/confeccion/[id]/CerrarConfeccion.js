'use client';

import { useState, useTransition } from 'react';
import { reabrirConfeccionAction, terminarConfeccionAction } from '@/modules/confeccion/actions';

/** Termina la confección de la referencia (sus tiempos quedan cerrados) o, el administrador, la vuelve a abrir. */
export default function CerrarConfeccion({ ordenId, abierta, puedeCerrar, puedeReabrir }) {
  const [error, setError] = useState('');
  const [enviando, iniciar] = useTransition();
  if (!abierta && !puedeReabrir) return null;
  const hacer = () => {
    if (abierta && !window.confirm('¿La referencia ya quedó confeccionada? Después no se le pueden cambiar los tiempos.')) return;
    iniciar(async () => {
      const r = await (abierta ? terminarConfeccionAction : reabrirConfeccionAction)(ordenId);
      setError(r?.ok ? '' : r?.error ?? 'No se pudo guardar');
    });
  };
  return (
    <section className="tarjeta agregar-subproceso">
      <div>
        <h3>{abierta ? '¿Ya se terminó esta referencia?' : 'Corregir los tiempos'}</h3>
        <p className="nota">
          {!abierta ? 'Vuelve a abrir la referencia para cambiar sus sesiones.' : puedeCerrar ? 'Al terminarla, sus tiempos quedan cerrados.' : 'Para terminarla, todas las sesiones deben tener su hora de fin.'}
        </p>
      </div>
      <button type="button" className={abierta ? undefined : 'secundario'} onClick={hacer} disabled={enviando || (abierta && !puedeCerrar)}>
        {enviando ? 'Un momento…' : abierta ? '✓ Terminar confección' : 'Volver a abrir'}
      </button>
      {error && <p className="texto-error nota" role="alert">{error}</p>}
    </section>
  );
}
