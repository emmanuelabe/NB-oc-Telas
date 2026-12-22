'use client';

import { useEffect, useReducer } from 'react';

const CADA_MS = 500;

/**
 * No muestra nada. Evita que un botón se quede pegado en "Guardando…" o "Un momento…".
 *
 * Al guardar, el servidor devuelve la página ya actualizada; a veces React la recibe pero no la
 * pinta hasta que algo más cambie en la pantalla (el guardado sí se hizo). Este componente cambia
 * un contador cada medio segundo, y con eso la pantalla pendiente se pinta sola.
 * Visto con Next 15.5.29 y 15.5.31: al actualizar Next se puede probar si ya no hace falta.
 */
export default function DespertarPantalla() {
  const [, cambiar] = useReducer((n) => n + 1, 0);
  useEffect(() => {
    const t = setInterval(cambiar, CADA_MS);
    return () => clearInterval(t);
  }, []);
  return null;
}
