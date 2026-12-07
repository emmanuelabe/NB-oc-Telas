'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';

const normalizar = (t) =>
  String(t ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/** Lista de telas (categorías) del inventario con búsqueda mientras se escribe. */
export default function CategoriasInventario({ categorias, elegida, total }) {
  const [busqueda, setBusqueda] = useState('');
  const filtradas = useMemo(() => {
    const q = normalizar(busqueda.trim());
    return q ? categorias.filter((c) => normalizar(c.nombre).includes(q)) : categorias;
  }, [busqueda, categorias]);

  return (
    <div className="inventario-lista">
      <input
        type="search"
        value={busqueda}
        onChange={(e) => setBusqueda(e.target.value)}
        placeholder="Buscar tela…"
        aria-label="Buscar tela"
      />
      <div className="nota" style={{ margin: '.4rem 0' }}>
        {categorias.length} tela{categorias.length === 1 ? '' : 's'} · {total} rollo{total === 1 ? '' : 's'} en total
      </div>
      <nav className="categorias-inventario">
        {filtradas.map((c) => (
          <Link
            key={c.slug}
            href={`/inventario?tipo=${c.slug}`}
            className={`categoria-inventario ${c.slug === elegida ? 'activa' : ''}`}
            scroll={false}
          >
            <span className="titulo">{c.nombre}</span>
            <span className="nota">
              {c.colores} color{c.colores === 1 ? '' : 'es'}
            </span>
            <span className="cantidad">{c.rollos}</span>
          </Link>
        ))}
        {filtradas.length === 0 && <p className="nota">Ninguna tela coincide.</p>}
      </nav>
    </div>
  );
}
