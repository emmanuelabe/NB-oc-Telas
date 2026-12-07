'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { normalizarBusqueda as normalizar } from '@/lib/formato';

/**
 * Lista de telas (categorías) con búsqueda mientras se escribe (por nombre, referencia, color o
 * proveedor) y filtro por proveedor. La búsqueda (?q=) y el proveedor (?prov=) van en la dirección
 * para que el panel de la derecha muestre solo lo que coincide (colores, rollos y pedidos).
 */
export default function ListaTelas({ categorias, elegida, proveedor = '', busquedaInicial = '' }) {
  const router = useRouter();
  const [busqueda, setBusqueda] = useState(busquedaInicial);
  const espera = useRef(null);

  const direccion = ({ tipo = elegida, q = busqueda, prov = proveedor } = {}) => {
    const params = new URLSearchParams();
    if (tipo) params.set('tipo', tipo);
    if (q.trim()) params.set('q', q.trim());
    if (prov) params.set('prov', prov);
    return `/telas${params.size ? `?${params}` : ''}`;
  };

  const proveedores = useMemo(
    () => [...new Set(categorias.flatMap((c) => c.proveedores ?? []))].sort((a, b) => a.localeCompare(b)),
    [categorias],
  );
  const coincide = (c, q, prov) => {
    if (prov && !(c.proveedores ?? []).includes(prov)) return false;
    if (!q) return true;
    return (
      normalizar(c.nombre).includes(q) ||
      c.busqueda.some((r) => normalizar(r).includes(q)) ||
      (c.proveedores ?? []).some((p) => normalizar(p).includes(q))
    );
  };
  const filtradas = useMemo(
    () => categorias.filter((c) => coincide(c, normalizar(busqueda.trim()), proveedor)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [busqueda, proveedor, categorias],
  );

  // Si la dirección cambia por fuera (ej. "Ver todos"), el buscador se pone igual.
  useEffect(() => {
    setBusqueda((actual) => (actual.trim() === busquedaInicial.trim() ? actual : busquedaInicial));
  }, [busquedaInicial]);

  // Al escribir se actualiza la dirección (con una pequeña espera para no recargar en cada letra).
  // Si la tela abierta ya no coincide, se cierra.
  useEffect(() => {
    if (busqueda.trim() === busquedaInicial.trim()) return;
    clearTimeout(espera.current);
    espera.current = setTimeout(() => {
      const sigue = elegida && filtradas.some((c) => c.slug === elegida);
      router.replace(direccion({ tipo: sigue ? elegida : filtradas.length === 1 ? filtradas[0].slug : null }), { scroll: false });
    }, 400);
    return () => clearTimeout(espera.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busqueda]);

  const cambiarProveedor = (prov) => {
    const q = normalizar(busqueda.trim());
    const sigue = elegida && categorias.some((c) => c.slug === elegida && coincide(c, q, prov));
    router.push(direccion({ tipo: sigue ? elegida : null, prov }), { scroll: false });
  };

  return (
    <div className="inventario-lista">
      <input
        type="search"
        value={busqueda}
        onChange={(e) => setBusqueda(e.target.value)}
        placeholder="Buscar tela, color o proveedor…"
        aria-label="Buscar tela, color o proveedor"
        autoComplete="off"
      />
      {proveedores.length > 0 && (
        <select
          value={proveedor}
          onChange={(e) => cambiarProveedor(e.target.value)}
          aria-label="Filtrar por proveedor"
          style={{ marginTop: '.4rem' }}
        >
          <option value="">Todos los proveedores</option>
          {proveedores.map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>
      )}
      <div className="nota" style={{ margin: '.4rem 0' }}>
        {filtradas.length === categorias.length
          ? `${categorias.length} tela${categorias.length === 1 ? '' : 's'}`
          : `${filtradas.length} de ${categorias.length} telas`}
      </div>
      <nav className="categorias-inventario">
        {filtradas.map((c) => (
          <Link
            key={c.slug}
            href={direccion({ tipo: c.slug })}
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
        {filtradas.length === 0 && (
          <p className="nota">
            Ninguna tela coincide{busqueda ? <> con &quot;{busqueda}&quot;</> : ''}{proveedor ? ` del proveedor ${proveedor}` : ''}.
          </p>
        )}
      </nav>
    </div>
  );
}
