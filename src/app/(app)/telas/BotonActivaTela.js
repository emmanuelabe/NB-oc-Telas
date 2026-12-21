'use client';

import { useTransition } from 'react';

/**
 * Habilita o deshabilita una tela (una tela deshabilitada no se puede usar en nuevas órdenes, pero
 * no se borra: conserva sus registros). Con `textos` cambia lo que dice el botón (ej. tela completa).
 */
export default function BotonActivaTela({ id, referencia, activa, accion, textos = ['Deshabilitar', 'Habilitar'] }) {
  const [cambiando, iniciarTransicion] = useTransition();

  function cambiar() {
    if (activa && !window.confirm(`¿Deshabilitar ${referencia}? No se borra: conserva sus registros y la puedes volver a habilitar cuando quieras. Mientras tanto no se podrá usar en nuevas órdenes.`)) return;
    iniciarTransicion(async () => {
      await accion(id, !activa);
    });
  }

  return (
    <button type="button" className={`pequeno ${activa ? 'peligro' : 'secundario'}`} disabled={cambiando} onClick={cambiar}>
      {cambiando ? 'Guardando…' : activa ? textos[0] : textos[1]}
    </button>
  );
}
