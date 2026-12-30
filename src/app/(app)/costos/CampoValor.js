'use client';

import { useState } from 'react';
import { escribir, leer } from '@/lib/costos';

/** Campo de número de los costos (hasta 3 decimales): guarda el número, o null si está vacío. */
export default function CampoValor({ valor, alCambiar, className = '', ...resto }) {
  const [texto, setTexto] = useState(null); // lo que se escribe; null = mostrar el valor
  const mal = texto !== null && Number.isNaN(leer(texto));
  return (
    <input
      {...resto}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      className={`campo-valor ${className}`}
      aria-invalid={mal || undefined}
      value={texto ?? escribir(valor)}
      onFocus={(e) => { setTexto(escribir(valor)); e.target.select(); }}
      onChange={(e) => {
        const t = e.target.value.replace(/[^\d.,]/g, '');
        setTexto(t);
        const n = leer(t);
        if (!Number.isNaN(n)) alCambiar(n);
      }}
      onBlur={() => setTexto(null)}
    />
  );
}
