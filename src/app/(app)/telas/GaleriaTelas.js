'use client';

import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import CambiarFoto from './CambiarFoto';
import { slugTipo } from '@/lib/reglas';

/** Quita tildes y pasa a minúsculas para comparar: "Rosá" -> "rosa". */
const normalizar = (texto) =>
  String(texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/** Galería de telas con búsqueda que filtra mientras se escribe. */
export default function GaleriaTelas({ telas, esAdmin, accionCambiarFoto, accionActiva, busquedaInicial = '' }) {
  const [busqueda, setBusqueda] = useState(busquedaInicial);
  const [, iniciarTransicion] = useTransition();
  const [cambiando, setCambiando] = useState(null);

  function cambiarActiva(tela) {
    if (tela.activa && !window.confirm(`¿Deshabilitar ${tela.referencia}? Ya no se podrá usar en nuevas órdenes.`)) return;
    setCambiando(tela.id);
    iniciarTransicion(async () => {
      await accionActiva(tela.id, !tela.activa);
      setCambiando(null);
    });
  }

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
            : `${telas.length} tela${telas.length === 1 ? '' : 's'} registrada${telas.length === 1 ? '' : 's'}` +
              (telas.some((t) => !t.activa) ? ` · ${telas.filter((t) => !t.activa).length} deshabilitada(s)` : '')}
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
            <div className={`tarjeta ${t.activa ? '' : 'tela-inactiva'}`} key={t.id}>
              {t.fotoUrl ? <img src={t.fotoUrl} alt={t.nombre} /> : <div className="sin-foto">Sin foto</div>}
              <div style={{ marginTop: '.5rem' }}>
                {!t.activa && <span className="etiqueta inactivo" style={{ marginBottom: '.3rem' }}>Deshabilitada</span>}
                <div><strong>{t.referencia}</strong></div>
                <div>{t.nombre}</div>
                <Link href={`/ordenes?referencia=${encodeURIComponent(t.referencia)}`} style={{ fontSize: '.85rem' }}>
                  Ver órdenes →
                </Link>
                <div className="acciones-tela">
                  <Link
                    href={`/telas/tipo/${slugTipo(t.nombre)}?color=${encodeURIComponent(t.referencia)}`}
                    className="boton secundario pequeno"
                  >
                    QR de {t.nombre}
                  </Link>
                  {esAdmin && t.activa && <CambiarFoto accion={accionCambiarFoto.bind(null, t.id)} />}
                  <button
                    type="button"
                    className={`pequeno ${t.activa ? 'peligro' : 'secundario'}`}
                    disabled={cambiando === t.id}
                    onClick={() => cambiarActiva(t)}
                  >
                    {cambiando === t.id ? 'Guardando…' : t.activa ? 'Deshabilitar' : 'Habilitar'}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
