'use client';

import { useRef } from 'react';

const menosMovimiento = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Panel rosado del inicio de sesión que sigue al cursor:
 * - Profundidad: logo, rollos y título se desplazan un poco, cada uno a distinta velocidad.
 * - Luz de cine: un brillo suave queda donde está el cursor.
 * Solo escribe variables CSS (--mx, --my, --luz-x, --luz-y, --luz); el movimiento está en globals.css.
 * Funciona solo con mouse (en celular no hay cursor) y se apaga si el equipo pide menos movimiento.
 */
export default function PanelInteractivo({ children }) {
  const panel = useRef(null);
  const cuadro = useRef(0);

  const mover = (e) => {
    if (e.pointerType !== 'mouse' || menosMovimiento()) return;
    const { clientX, clientY } = e;
    cancelAnimationFrame(cuadro.current);
    cuadro.current = requestAnimationFrame(() => {
      const el = panel.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const x = clientX - r.left;
      const y = clientY - r.top;
      el.style.setProperty('--mx', ((x / r.width) * 2 - 1).toFixed(3));
      el.style.setProperty('--my', ((y / r.height) * 2 - 1).toFixed(3));
      el.style.setProperty('--luz-x', `${Math.round(x)}px`);
      el.style.setProperty('--luz-y', `${Math.round(y)}px`);
      el.style.setProperty('--luz', '1');
    });
  };

  const salir = () => {
    cancelAnimationFrame(cuadro.current);
    const el = panel.current;
    if (!el) return;
    el.style.setProperty('--mx', '0');
    el.style.setProperty('--my', '0');
    el.style.setProperty('--luz', '0');
  };

  return (
    <section ref={panel} className="login-panel" aria-label="Nauty Blue" onPointerMove={mover} onPointerLeave={salir}>
      {children}
    </section>
  );
}
