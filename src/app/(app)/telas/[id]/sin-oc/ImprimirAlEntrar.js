'use client';

import { useEffect } from 'react';

/** Abre la ventana de impresión del navegador (hoja carta / PDF) apenas se abre la página. */
export default function ImprimirAlEntrar() {
  useEffect(() => {
    const t = setTimeout(() => window.print(), 400);
    return () => clearTimeout(t);
  }, []);
  return null;
}
