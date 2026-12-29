'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { escribirNumero, leerNumero } from '@/lib/numeros';
import { redondear } from '@/lib/reglas';

/**
 * Campo de número a la colombiana: "1.200" son mil doscientos y "12,5" doce y medio, sin importar el
 * idioma del navegador. Al salir del campo el número queda escrito con su punto de miles.
 * `value` y `alCambiar` usan el número normal como texto ("1200", "12.5"), listo para calcular.
 * Con `name`, eso mismo es lo que se envía en el formulario.
 */
export default function CampoNumero({ value, alCambiar, name, min, max, entero = false, onBlur, onFocus, onMouseDown, ...resto }) {
  const canonico = value === null || value === undefined ? '' : String(value);
  const [texto, setTexto] = useState(null); // lo que se está escribiendo; null = mostrar el valor
  const ref = useRef(null);
  const conClic = useRef(false); // se entró tocando el campo (no con Tab)
  const marcar = useRef(false);

  // Al entrar con Tab el navegador marca todo el número, pero quitarle los puntos de miles borra esa marca
  // y lo que se escribe quedaría pegado detrás (7.000 → 70007500): se vuelve a marcar.
  useLayoutEffect(() => {
    if (!marcar.current) return;
    marcar.current = false;
    ref.current?.select();
  }, [texto]);

  // Mismos avisos del navegador que tenía el campo de tipo número.
  useEffect(() => {
    const n = canonico === '' ? null : Number(canonico);
    let error = '';
    if (n !== null) {
      if (!Number.isFinite(n)) error = 'Escribe un número, ej.: 1.200 o 12,5';
      else if (entero && !Number.isInteger(n)) error = 'Escribe un número entero';
      else if (min !== undefined && n < Number(min)) error = `Debe ser ${escribirNumero(min)} o más`;
      else if (max !== undefined && n > Number(max)) error = `Debe ser ${escribirNumero(max)} o menos`;
    }
    ref.current?.setCustomValidity(error);
  }, [canonico, entero, min, max]);

  return (
    <>
      <input
        {...resto}
        ref={ref}
        type="text"
        inputMode={entero ? 'numeric' : 'decimal'}
        autoComplete="off"
        value={texto ?? escribirNumero(canonico)}
        onMouseDown={(e) => {
          conClic.current = document.activeElement !== e.currentTarget;
          onMouseDown?.(e);
        }}
        onFocus={(e) => {
          // Mientras se edita va sin puntos de miles, para corregir cifras sin enredos.
          if (texto === null && canonico !== '' && Number.isFinite(Number(canonico))) {
            marcar.current = !conClic.current;
            setTexto(canonico.replace('.', ','));
          }
          conClic.current = false;
          onFocus?.(e);
        }}
        onChange={(e) => {
          const escrito = e.target.value.replace(/[^\d.,]/g, '');
          setTexto(escrito);
          const n = leerNumero(escrito);
          alCambiar(n === null ? '' : Number.isNaN(n) ? escrito : String(redondear(n)));
        }}
        onBlur={(e) => {
          // Si solo se cambió de ventana, el campo sigue abierto como estaba.
          if (document.activeElement !== e.currentTarget) setTexto(null);
          onBlur?.(e);
        }}
      />
      {name && <input type="hidden" name={name} value={canonico} disabled={resto.disabled} />}
    </>
  );
}
