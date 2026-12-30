'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { TEJIDOS } from '@/lib/confeccion';
import { cambiarCategoriaAction, iniciarConfeccionAction } from '@/modules/confeccion/actions';

/** Tejido (plano o punto) y, según el tejido, la categoría de la prenda. */
export default function EscogerCategoria({ ordenId, categorias, tejidoInicial = '', categoriaInicial = '', corregir = false }) {
  const [tejido, setTejido] = useState(tejidoInicial);
  const [categoria, setCategoria] = useState(String(categoriaInicial));
  const [aviso, setAviso] = useState(null);
  const [enviando, iniciar] = useTransition();
  const lista = categorias.filter((c) => c.tejido === tejido);
  const guardar = (e) => {
    e.preventDefault();
    iniciar(async () => {
      const r = await (corregir ? cambiarCategoriaAction : iniciarConfeccionAction)(ordenId, categoria);
      setAviso(r?.ok ? (corregir ? { ok: 'Guardado.' } : null) : { error: r?.error ?? 'No se pudo guardar' });
    });
  };
  return (
    <form onSubmit={guardar}>
      <fieldset className="conf-tejidos">
        <legend className="etiqueta-campo">Tejido</legend>
        {Object.entries(TEJIDOS).map(([valor, nombre]) => (
          <label key={valor} className={tejido === valor ? 'elegido' : undefined}>
            <input type="radio" name={`tejido-${ordenId}`} value={valor} checked={tejido === valor} onChange={() => { setTejido(valor); setCategoria(''); }} />
            {nombre}
          </label>
        ))}
      </fieldset>
      <div className="campo" style={{ maxWidth: '22rem' }}>
        <label htmlFor="categoria">Categoría de la prenda</label>
        <select id="categoria" value={categoria} onChange={(e) => setCategoria(e.target.value)} disabled={!tejido} required>
          <option value="">{tejido ? 'Selecciona…' : 'Primero escoge el tejido'}</option>
          {lista.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </select>
        <div className="nota">¿No está? Agrégala en <Link href="/confeccion/categorias">Categorías y procesos</Link>.</div>
      </div>
      {aviso?.error && <div className="alerta error" role="alert">{aviso.error}</div>}
      {aviso?.ok && <div className="alerta ok" role="status">{aviso.ok}</div>}
      <button type="submit" disabled={enviando || !categoria}>{enviando ? 'Un momento…' : corregir ? 'Guardar' : '▶ Iniciar confección'}</button>
    </form>
  );
}
