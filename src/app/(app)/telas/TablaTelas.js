'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { normalizarBusqueda as normalizar } from '@/lib/formato';
import { colorDe } from '@/lib/colores';

const MATERIALES = { PLANO: 'Plano', PUNTO: 'Punto', INDIGO: 'Índigo' };
const CLASE_MATERIAL = { PLANO: 'tag-plano', PUNTO: 'tag-punto', INDIGO: 'tag-indigo' };
const POR_PAGINA = 150;

const fmt = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 });

/**
 * Inventario Telas, diseño "tabla con panel de detalle": buscador grande, filtros por botones
 * (con saldo / liquidadas, tejido, subtipo) y una tabla de telas con sus colores, ubicación y metros.
 * Al tocar una tela se abre su detalle a la derecha (y debajo, todo lo demás).
 */
export default function TablaTelas({ categorias, elegida, busquedaInicial = '', proveedor = '' }) {
  const router = useRouter();
  const [busqueda, setBusqueda] = useState(busquedaInicial);
  const [estado, setEstado] = useState('saldo'); // saldo | liquidadas | todas
  const [material, setMaterial] = useState('');
  const [subtipo, setSubtipo] = useState('');
  const [orden, setOrden] = useState('metros');
  const [limite, setLimite] = useState(POR_PAGINA);
  const espera = useRef(null);

  const direccion = ({ tipo = elegida, q = busqueda } = {}) => {
    const params = new URLSearchParams();
    if (tipo) params.set('tipo', tipo);
    if (q.trim()) params.set('q', q.trim());
    if (proveedor) params.set('prov', proveedor);
    return `/telas${params.size ? `?${params}` : ''}`;
  };

  const conteo = useMemo(() => {
    const c = { saldo: 0, liquidadas: 0, PLANO: 0, PUNTO: 0, INDIGO: 0 };
    for (const t of categorias) {
      if (t.metros > 0.005) c.saldo++;
      else c.liquidadas++;
    }
    for (const t of categorias) if (estado === 'todas' || (estado === 'saldo') === t.metros > 0.005) for (const m of t.materiales) c[m]++;
    return c;
  }, [categorias, estado]);

  const subtipos = useMemo(
    () => [...new Set(categorias.flatMap((c) => c.subtipos))].sort((a, b) => a.localeCompare(b, 'es')),
    [categorias],
  );

  const filtradas = useMemo(() => {
    const q = normalizar(busqueda.trim());
    const lista = categorias.filter((c) => {
      if (estado === 'saldo' && !(c.metros > 0.005)) return false;
      if (estado === 'liquidadas' && c.metros > 0.005) return false;
      if (material && !c.materiales.includes(material)) return false;
      if (subtipo && !c.subtipos.includes(subtipo)) return false;
      if (!q) return true;
      return normalizar(c.nombre).includes(q) || c.busqueda.some((t) => normalizar(t).includes(q));
    });
    const porNombre = (a, b) => a.nombre.localeCompare(b.nombre, 'es');
    return lista.sort(orden === 'metros' ? (a, b) => b.metros - a.metros || porNombre(a, b) : porNombre);
  }, [categorias, busqueda, estado, material, subtipo, orden]);

  const maximo = Math.max(1, ...filtradas.slice(0, limite).map((c) => c.metros));

  // Si la tela abierta no está en la lista (ej. está liquidada), se muestran todas para no perderla.
  useEffect(() => {
    const abierta = categorias.find((c) => c.slug === elegida);
    if (abierta && !(abierta.metros > 0.005) && estado === 'saldo') setEstado('todas');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elegida]);

  useEffect(() => setLimite(POR_PAGINA), [busqueda, estado, material, subtipo, orden]);

  // La búsqueda va en la dirección (con una pequeña espera) para que el detalle muestre solo lo que coincide.
  useEffect(() => {
    if (busqueda.trim() === busquedaInicial.trim()) return;
    clearTimeout(espera.current);
    espera.current = setTimeout(() => router.replace(direccion(), { scroll: false }), 450);
    return () => clearTimeout(espera.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busqueda]);

  const Chip = ({ activo, onClick, children }) => (
    <button type="button" className={`chip-filtro ${activo ? 'activo' : ''}`} onClick={onClick}>{children}</button>
  );

  return (
    <div className="tabla-telas">
      <input
        type="search"
        className="buscador-grande"
        value={busqueda}
        onChange={(e) => setBusqueda(e.target.value)}
        placeholder="Buscar tela, color, ubicación o proveedor…"
        aria-label="Buscar tela"
        autoComplete="off"
      />
      <div className="chips-filtro">
        <Chip activo={estado === 'saldo'} onClick={() => setEstado('saldo')}>Con saldo <b>{conteo.saldo}</b></Chip>
        <Chip activo={estado === 'liquidadas'} onClick={() => setEstado('liquidadas')}>Liquidadas {conteo.liquidadas}</Chip>
        <Chip activo={estado === 'todas'} onClick={() => setEstado('todas')}>Todas</Chip>
        <span className="separador-chips" />
        <Chip activo={!material} onClick={() => setMaterial('')}>Todos los tejidos</Chip>
        {Object.entries(MATERIALES).map(([v, t]) => (
          <Chip key={v} activo={material === v} onClick={() => setMaterial(material === v ? '' : v)}>{t} {conteo[v]}</Chip>
        ))}
        <span className="separador-chips" />
        {subtipos.length > 0 && (
          <select value={subtipo} onChange={(e) => setSubtipo(e.target.value)} aria-label="Subtipo" className="select-chip">
            <option value="">Subtipo: todos</option>
            {subtipos.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        )}
        <select value={orden} onChange={(e) => setOrden(e.target.value)} aria-label="Ordenar" className="select-chip">
          <option value="metros">Ordenar: más metros</option>
          <option value="nombre">Ordenar: nombre A–Z</option>
        </select>
      </div>

      <div className="nota" style={{ margin: '0 0 .4rem' }}>
        {filtradas.length} tela{filtradas.length === 1 ? '' : 's'}
        {busqueda.trim() ? <> que coinciden con &quot;{busqueda.trim()}&quot;</> : ''}
      </div>

      <div className="tarjeta tabla-contenedor" style={{ padding: 0 }}>
        {filtradas.length === 0 ? (
          <p className="vacio">Ninguna tela coincide. Prueba con otra palabra o quita algún filtro.</p>
        ) : (
          <table className="tabla-apilable tabla-telas-lista">
            <thead>
              <tr>
                <th>Tela</th>
                <th>Tejido · subtipo</th>
                <th>Colores</th>
                <th>Ubicación</th>
                <th style={{ width: '9.5rem' }}>Metros</th>
              </tr>
            </thead>
            <tbody>
              {filtradas.slice(0, limite).map((c) => (
                <tr
                  key={c.slug}
                  className={`fila-tela ${c.slug === elegida ? 'seleccionada' : ''} ${c.inactiva ? 'tela-inactiva' : ''}`}
                  onClick={() => router.push(direccion({ tipo: c.slug }), { scroll: false })}
                >
                  <td data-label="Tela" className="celda-titulo">
                    <Link href={direccion({ tipo: c.slug })} scroll={false} onClick={(e) => e.stopPropagation()}>{c.nombre}</Link>
                  </td>
                  <td data-label="Tejido">
                    {c.materiales.map((m) => <span key={m} className={`tag-tejido ${CLASE_MATERIAL[m]}`}>{MATERIALES[m]}</span>)}
                    {c.subtipos.filter((s) => !c.materiales.includes(s)).slice(0, 1).map((s) => <span key={s} className="nota"> {s.toLowerCase()}</span>)}
                    {!c.materiales.length && !c.subtipos.length && <span className="nota">—</span>}
                  </td>
                  <td data-label="Colores">
                    <span className="puntos-color" title={c.colores.map((x) => x.etiqueta).join(', ')}>
                      {c.colores.slice(0, 5).map((x) => <span key={x.id} className="punto-color" style={{ background: colorDe(x.etiqueta) }} />)}
                    </span>
                    <span className="nota"> {c.colores.length}</span>
                  </td>
                  <td data-label="Ubicación">{c.ubicaciones.slice(0, 2).join(' · ') || <span className="nota">—</span>}</td>
                  <td data-label="Metros">
                    {c.metros > 0.005 ? (
                      <>
                        <strong>{fmt.format(c.metros)} m</strong>
                        <div className="barra-metros"><span style={{ width: `${Math.max(2, (c.metros / maximo) * 100)}%` }} /></div>
                      </>
                    ) : (
                      <span className="nota">Liquidada</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {filtradas.length > limite && (
        <div style={{ textAlign: 'center', marginTop: '.6rem' }}>
          <button type="button" className="secundario" onClick={() => setLimite((l) => l + POR_PAGINA)}>
            Mostrar más ({filtradas.length - limite} restantes)
          </button>
        </div>
      )}
    </div>
  );
}

