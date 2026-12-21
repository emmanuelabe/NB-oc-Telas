'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { normalizarBusqueda as normalizar } from '@/lib/formato';

const MATERIALES = { PLANO: 'Plano', PUNTO: 'Punto', INDIGO: 'Índigo' };
const fmt = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 });
const conSaldo = (c) => c.metros > 0.005;

/**
 * Lista de telas (categorías) con búsqueda mientras se escribe (por nombre, referencia, color,
 * ubicación o proveedor), filtro por proveedor, por tejido y por saldo. Cada tela muestra sus metros
 * en bodega (rollos con QR + inventario sin QR). La búsqueda (?q=) y el proveedor (?prov=) van en la dirección
 * para que el panel de la derecha muestre solo lo que coincide (colores, rollos y pedidos).
 */
export default function ListaTelas({ categorias, elegida, proveedor = '', busquedaInicial = '' }) {
  const router = useRouter();
  const [busqueda, setBusqueda] = useState(busquedaInicial);
  const [soloSaldo, setSoloSaldo] = useState(false);
  const [estado, setEstado] = useState('habilitadas'); // habilitadas | deshabilitadas | todas
  const [material, setMaterial] = useState('');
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
    if (soloSaldo && !conSaldo(c) && c.slug !== elegida) return false;
    if (estado === 'habilitadas' && c.inactiva && c.slug !== elegida) return false;
    if (estado === 'deshabilitadas' && !c.inactiva) return false;
    if (material && !c.materiales.includes(material)) return false;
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
    [busqueda, proveedor, categorias, soloSaldo, material, estado, elegida],
  );

  // Al escoger una tela, su detalle se ve de una: si quedó fuera de la pantalla, se baja/sube hasta él.
  useEffect(() => {
    if (!elegida) return;
    const detalle = document.querySelector('.inventario-detalle');
    if (!detalle) return;
    const { top } = detalle.getBoundingClientRect();
    if (top < 0 || top > window.innerHeight * 0.6) detalle.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [elegida]);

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
        placeholder="Buscar tela, color, ubicación o proveedor…"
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
      <div className="filtros-lista-telas">
        <select value={material} onChange={(e) => setMaterial(e.target.value)} aria-label="Filtrar por tejido">
          <option value="">Todos los tejidos</option>
          {Object.entries(MATERIALES).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
        <select
          value={estado}
          onChange={(e) => {
            setEstado(e.target.value);
            // Las deshabilitadas casi nunca tienen saldo: para verlas se muestran con o sin saldo.
            if (e.target.value !== 'habilitadas') setSoloSaldo(false);
          }}
          aria-label="Habilitadas o deshabilitadas"
        >
          <option value="habilitadas">Habilitadas</option>
          <option value="deshabilitadas">Deshabilitadas</option>
          <option value="todas">Todas</option>
        </select>
      </div>
      <div className="filtros-lista-telas">
        <label className="check-saldo">
          <input type="checkbox" checked={soloSaldo} onChange={(e) => setSoloSaldo(e.target.checked)} /> Solo con tela disponible
        </label>
      </div>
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
            <span className="metros-lista">{conSaldo(c) ? `${fmt.format(c.metros)} m` : <span className="nota">Agotada</span>}</span>
            <span className="nota">
              {c.colores} color{c.colores === 1 ? '' : 'es'}
              {c.materiales.length ? ` · ${c.materiales.map((m) => MATERIALES[m]).join(', ')}` : ''}
              {c.inactiva ? ' · deshabilitada' : ''}
            </span>
          </Link>
        ))}
        {filtradas.length === 0 && (
          <p className="nota">
            Ninguna tela coincide{busqueda ? <> con &quot;{busqueda}&quot;</> : ''}{proveedor ? ` del proveedor ${proveedor}` : ''}
            {material ? ` de tejido ${MATERIALES[material].toLowerCase()}` : ''}{soloSaldo ? ' con tela disponible' : ''}{estado === 'deshabilitadas' ? ' deshabilitada' : ''}.
          </p>
        )}
      </nav>
    </div>
  );
}
