'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';

const normalizar = (t) =>
  String(t ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/** Lista de telas (categorías) con búsqueda mientras se escribe (por nombre, referencia o color). */
export default function ListaTelas({ categorias, elegida }) {
  const [busqueda, setBusqueda] = useState('');
  const filtradas = useMemo(() => {
    const q = normalizar(busqueda.trim());
    if (!q) return categorias;
    return categorias.filter((c) => normalizar(c.nombre).includes(q) || c.busqueda.some((r) => normalizar(r).includes(q)));
  }, [busqueda, categorias]);

  return (
    <div className="inventario-lista">
      <input
        type="search"
        value={busqueda}
        onChange={(e) => setBusqueda(e.target.value)}
        placeholder="Buscar tela, referencia o color…"
        aria-label="Buscar tela, referencia o color"
        autoComplete="off"
      />
      <div className="nota" style={{ margin: '.4rem 0' }}>
        {categorias.length} tela{categorias.length === 1 ? '' : 's'}
      </div>
      <nav className="categorias-inventario">
        {filtradas.map((c) => (
          <Link
            key={c.slug}
            href={`/telas?tipo=${c.slug}`}
            className={`categoria-inventario ${c.slug === elegida ? 'activa' : ''} ${c.inactiva ? 'tela-inactiva' : ''}`}
            scroll={false}
          >
            <span className="titulo">{c.nombre}</span>
            <span className="nota">
              {c.colores} color{c.colores === 1 ? '' : 'es'}
              {c.inactiva ? ' · deshabilitada' : ''}
            </span>
          </Link>
        ))}
        {filtradas.length === 0 && <p className="nota">Ninguna tela coincide con &quot;{busqueda}&quot;.</p>}
      </nav>
    </div>
  );
}
