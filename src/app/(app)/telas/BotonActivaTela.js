'use client';

import { useTransition } from 'react';

/** Habilita o deshabilita una tela (una tela deshabilitada no se puede usar en nuevas órdenes). */
export default function BotonActivaTela({ id, referencia, activa, accion }) {
  const [cambiando, iniciarTransicion] = useTransition();

  function cambiar() {
    if (activa && !window.confirm(`¿Deshabilitar ${referencia}? Ya no se podrá usar en nuevas órdenes.`)) return;
    iniciarTransicion(async () => {
      await accion(id, !activa);
    });
  }

  return (
    <button type="button" className={`pequeno ${activa ? 'peligro' : 'secundario'}`} disabled={cambiando} onClick={cambiar}>
      {cambiando ? 'Guardando…' : activa ? 'Deshabilitar' : 'Habilitar'}
    </button>
  );
}
