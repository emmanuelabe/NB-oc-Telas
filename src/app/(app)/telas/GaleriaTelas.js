'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import CambiarFoto from './CambiarFoto';

/** Quita tildes y pasa a minúsculas para comparar: "Rosá" -> "rosa". */
const normalizar = (texto) =>
  String(texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/** Galería de telas con búsqueda que filtra mientras se escribe. */
export default function GaleriaTelas({ telas, esAdmin, accionCambiarFoto, busquedaInicial = '' }) {
  const [busqueda, setBusqueda] = useState(busquedaInicial);

  const filtradas = useMemo(() => {
    const q = normalizar(busqueda.trim());
    if (!q) return telas;
    return telas.filter((t) => normalizar(t.referencia).includes(q) || normalizar(t.nombre).includes(q));
  }, [telas, busqueda]);

  return (
    <>
      <div className="tarjeta buscador-telas">
        <label htmlFor="buscar-tela">Buscar tela</label>
        <div style={{ display: 'flex', gap: '.5rem', alignItems: 'center' }}>
          <input
            id="buscar-tela"
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Escribe una referencia o un nombre, ej.: ro"
            autoComplete="off"
            autoFocus
          />
          {busqueda && (
            <button type="button" className="secundario pequeno" onClick={() => setBusqueda('')}>Limpiar</button>
          )}
        </div>
        <div className="nota" style={{ marginTop: '.35rem' }}>
          {busqueda.trim()
            ? `${filtradas.length} de ${telas.length} tela${telas.length === 1 ? '' : 's'}`
            : `${telas.length} tela${telas.length === 1 ? '' : 's'} registrada${telas.length === 1 ? '' : 's'}`}
        </div>
      </div>

      {telas.length === 0 ? (
        <div className="tarjeta vacio">
          <p>No hay telas registradas.</p>
          <Link href="/ordenes/nueva" className="boton">Crear una orden de compra</Link>
        </div>
      ) : filtradas.length === 0 ? (
        <div className="tarjeta vacio">
          <p>Ninguna tela coincide con &quot;{busqueda}&quot;.</p>
        </div>
      ) : (
        <div className="galeria">
          {filtradas.map((t) => (
            <div className="tarjeta" key={t.id}>
              {t.fotoUrl ? <img src={t.fotoUrl} alt={t.nombre} /> : <div className="sin-foto">Sin foto</div>}
              <div style={{ marginTop: '.5rem' }}>
                <strong>{t.referencia}</strong>
                <div>{t.nombre}</div>
                <Link href={`/ordenes?referencia=${encodeURIComponent(t.referencia)}`} style={{ fontSize: '.85rem' }}>
                  Ver órdenes →
                </Link>
                {esAdmin && (
                  <div style={{ marginTop: '.5rem' }}>
                    <CambiarFoto accion={accionCambiarFoto.bind(null, t.id)} />
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
