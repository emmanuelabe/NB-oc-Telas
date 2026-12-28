'use client';

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { normal } from '@/lib/stock-tela';

const MAXIMO = 60; // opciones que se muestran a la vez (escribiendo salen las demás)

/**
 * Lista para escoger escribiendo: se escribe cualquier parte del nombre y quedan solo las que coinciden
 * (sin importar tildes, mayúsculas ni el orden de las palabras). Sirve con el dedo y con el teclado
 * (flechas, Enter y Esc).
 * opciones: [{ valor, texto, nota? }]. `valor` es la escogida ('' = ninguna); con `siempreVacio` el campo
 * se limpia al escoger (para ir agregando varias).
 */
export default function Buscador({ id, opciones, valor = '', alEscoger, siempreVacio = false, vacio = 'No hay ninguna con ese nombre', className = '', required, disabled, ...resto }) {
  const idLista = useId();
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState(''); // lo que se está escribiendo mientras está abierto
  const [marcada, setMarcada] = useState(0);
  const [lugar, setLugar] = useState(null);
  const campo = useRef(null);
  const lista = useRef(null);
  const escogida = opciones.find((o) => o.valor === valor);

  const encontradas = useMemo(() => {
    const partes = normal(texto).split(' ').filter(Boolean);
    if (!partes.length) return opciones;
    const con = opciones
      .map((o) => ({ o, t: normal(o.texto) }))
      .filter(({ t }) => partes.every((p) => t.includes(p)));
    // Primero las que empiezan por lo escrito.
    return [...con.filter(({ t }) => t.startsWith(partes[0])), ...con.filter(({ t }) => !t.startsWith(partes[0]))].map(({ o }) => o);
  }, [opciones, texto]);
  const visibles = encontradas.slice(0, MAXIMO);

  // La lista va pegada al campo pero por encima de todo: dentro de una tabla con barra quedaría cortada.
  useLayoutEffect(() => {
    if (!abierto) return undefined;
    const ubicar = () => {
      const c = campo.current?.getBoundingClientRect();
      if (!c) return;
      const pantalla = window.visualViewport;
      const alto = (pantalla?.height ?? window.innerHeight) + (pantalla?.offsetTop ?? 0);
      const abajo = alto - c.bottom - 8;
      const arriba = c.top - 8;
      const haciaArriba = abajo < 180 && arriba > abajo;
      const ancho = Math.min(Math.max(c.width, 260), window.innerWidth - 16);
      setLugar({
        left: Math.max(8, Math.min(c.left, window.innerWidth - ancho - 8)),
        width: ancho,
        maxHeight: Math.min(320, Math.max(120, haciaArriba ? arriba : abajo)),
        ...(haciaArriba ? { bottom: window.innerHeight - c.top + 4 } : { top: c.bottom + 4 }),
      });
    };
    ubicar();
    window.addEventListener('scroll', ubicar, true);
    window.addEventListener('resize', ubicar);
    window.visualViewport?.addEventListener('resize', ubicar);
    return () => {
      window.removeEventListener('scroll', ubicar, true);
      window.removeEventListener('resize', ubicar);
      window.visualViewport?.removeEventListener('resize', ubicar);
    };
  }, [abierto]);

  useEffect(() => {
    if (abierto) lista.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [abierto, marcada]);

  const abrir = () => {
    if (abierto || disabled) return;
    setTexto('');
    setMarcada(Math.max(0, siempreVacio ? 0 : opciones.findIndex((o) => o.valor === valor)));
    setAbierto(true);
  };
  const cerrar = () => {
    setAbierto(false);
    setTexto('');
  };
  const escoger = (o) => {
    cerrar();
    if (siempreVacio || o.valor !== valor) alEscoger(o.valor);
  };

  // Mensaje del navegador si es obligatorio y no se ha escogido ninguna.
  useEffect(() => {
    campo.current?.setCustomValidity(required && !escogida ? 'Escoge una de la lista' : '');
  }, [required, escogida]);

  const alTeclado = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!abierto) return abrir();
      setMarcada((m) => Math.max(0, Math.min(visibles.length - 1, m + (e.key === 'ArrowDown' ? 1 : -1))));
    } else if (e.key === 'Enter') {
      // Nunca envía el formulario: escoge la opción marcada.
      e.preventDefault();
      if (abierto && visibles[marcada]) escoger(visibles[marcada]);
    } else if (e.key === 'Escape' && abierto) {
      e.preventDefault();
      cerrar();
    }
    return undefined;
  };

  return (
    <span className={`buscador ${className}`}>
      <input
        {...resto}
        id={id}
        ref={campo}
        type="text"
        role="combobox"
        aria-expanded={abierto}
        aria-controls={idLista}
        aria-autocomplete="list"
        aria-activedescendant={abierto && visibles[marcada] ? `${idLista}-${marcada}` : undefined}
        aria-required={required || undefined}
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        value={abierto ? texto : siempreVacio ? '' : escogida?.texto ?? ''}
        placeholder={abierto && escogida && !siempreVacio ? escogida.texto : resto.placeholder}
        onFocus={abrir}
        onClick={abrir}
        onBlur={cerrar}
        onChange={(e) => {
          // Si estaba cerrada, el campo traía la escogida: vale solo lo que se acaba de escribir.
          setTexto(abierto ? e.target.value : e.nativeEvent.data ?? '');
          setMarcada(0);
          setAbierto(true);
        }}
        onKeyDown={alTeclado}
      />
      {abierto && lugar && (
        // Con preventDefault el campo no pierde el foco al tocar la lista.
        <ul id={idLista} ref={lista} role="listbox" className="buscador-lista" style={lugar} onMouseDown={(e) => e.preventDefault()}>
          {visibles.map((o, i) => (
            <li
              key={o.valor || '(ninguna)'}
              id={`${idLista}-${i}`}
              role="option"
              aria-selected={i === marcada}
              className={o.valor === valor && !siempreVacio ? 'escogida' : undefined}
              onMouseEnter={() => setMarcada(i)}
              onClick={() => escoger(o)}
            >
              {o.texto}
              {o.nota && <small>{o.nota}</small>}
            </li>
          ))}
          {!visibles.length && <li className="nota" aria-disabled="true">{vacio}</li>}
          {encontradas.length > visibles.length && (
            <li className="nota" aria-disabled="true">Hay {encontradas.length - visibles.length} más: escribe el nombre para encontrarlas</li>
          )}
        </ul>
      )}
    </span>
  );
}
