'use client';

import { useEffect } from 'react';

// Hoja carta con márgenes de 8 mm (ver @page ficha en interior.css), en milímetros.
const ANCHO = 215.9 - 16;
const ALTO = 279.4 - 16 - 2; // 2 mm de holgura para que no se pase a otra hoja por redondeos
const MM = 25.4 / 96;

/**
 * Hace que la ficha técnica salga completa en una sola hoja: justo antes de imprimir la pone en su
 * versión compacta, mide cuánto ocupa y, si no cabe, la achica lo necesario.
 */
export default function UnaHoja({ selector = '.ficha-impresa' }) {
  useEffect(() => {
    const ajustar = () => {
      const ficha = document.querySelector(selector);
      if (!ficha) return;
      ficha.classList.add('imprimiendo');
      ficha.style.zoom = '';
      ficha.style.width = `${ANCHO}mm`;
      const alto = ficha.getBoundingClientRect().height * MM;
      if (alto <= ALTO) return;
      // Más angosta de lo que cabe: se agranda el ancho para que al achicarla siga ocupando la hoja.
      let escala = ALTO / alto;
      for (let i = 0; i < 3; i++) {
        ficha.style.width = `${ANCHO / escala}mm`;
        ficha.style.zoom = String(escala);
        const ahora = ficha.getBoundingClientRect().height * MM;
        if (ahora <= ALTO) break;
        escala *= ALTO / ahora;
      }
    };
    const volver = () => {
      const ficha = document.querySelector(selector);
      if (!ficha) return;
      ficha.classList.remove('imprimiendo');
      ficha.style.zoom = '';
      ficha.style.width = '';
    };
    window.addEventListener('beforeprint', ajustar);
    window.addEventListener('afterprint', volver);
    return () => {
      window.removeEventListener('beforeprint', ajustar);
      window.removeEventListener('afterprint', volver);
    };
  }, [selector]);
  return null;
}
