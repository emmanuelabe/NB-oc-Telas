'use client';

import { useState, useTransition } from 'react';
import { FILAS_COSTO } from '@/lib/confeccion';
import { activarCategoriaAction, activarProcesoAction, guardarCategoriaAction, guardarProcesoAction } from '@/modules/confeccion/actions';

/** Lista para agregar, cambiar el nombre y desactivar categorías de un tejido, o procesos. */
export default function Lista({ titulo, tipo, tejido, filas }) {
  const esProceso = tipo === 'proceso';
  const [nuevo, setNuevo] = useState('');
  const [fila, setFila] = useState('CONFECCION');
  const [editando, setEditando] = useState(null); // { id, nombre, filaCosto }
  const [error, setError] = useState('');
  const [enviando, iniciar] = useTransition();
  const hacer = (accion, alTerminar) =>
    iniciar(async () => {
      const r = await accion();
      setError(r?.ok ? '' : r?.error ?? 'No se pudo guardar');
      if (r?.ok) alTerminar?.();
    });
  const guardar = (id, nombre, filaCosto) => (esProceso ? guardarProcesoAction(id, { nombre, filaCosto }) : guardarCategoriaAction(id, { nombre, tejido }));
  const activar = (f) => (esProceso ? activarProcesoAction(f.id, !f.activo) : activarCategoriaAction(f.id, !f.activo));
  const Filas = ({ valor, alCambiar }) => (
    <select value={valor} onChange={(e) => alCambiar(e.target.value)} aria-label="Fila de la hoja de costos donde va su tiempo">
      {Object.entries(FILAS_COSTO).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
    </select>
  );
  return (
    <section className="tarjeta">
      <h2>{titulo} <span className="cuenta-seccion">{filas.filter((f) => f.activo).length}</span></h2>
      {esProceso && <p className="nota">La lista de al lado dice en qué fila de la hoja de costos se suma su tiempo.</p>}
      {error && <div className="alerta error" role="alert">{error}</div>}
      <ul className="conf-lista">
        {filas.map((f) =>
          editando?.id === f.id ? (
            <li key={f.id}>
              <form onSubmit={(e) => { e.preventDefault(); hacer(() => guardar(f.id, editando.nombre, editando.filaCosto), () => setEditando(null)); }}>
                <input value={editando.nombre} maxLength={80} onChange={(e) => setEditando({ ...editando, nombre: e.target.value })} aria-label="Nombre" autoFocus required />
                {esProceso && Filas({ valor: editando.filaCosto, alCambiar: (v) => setEditando({ ...editando, filaCosto: v }) })}
                <button type="submit" className="pequeno" disabled={enviando}>Guardar</button>
                <button type="button" className="pequeno secundario" onClick={() => setEditando(null)}>Cancelar</button>
              </form>
            </li>
          ) : (
            <li key={f.id} className={f.activo ? undefined : 'inactiva'}>
              <span>{f.nombre}{esProceso && <span className="nota"> → {FILAS_COSTO[f.filaCosto]}</span>}</span>
              <button type="button" className="pequeno secundario" disabled={enviando} onClick={() => setEditando(f)}>Editar</button>
              <button type="button" className="pequeno secundario" disabled={enviando} onClick={() => hacer(() => activar(f))}>{f.activo ? 'Desactivar' : 'Activar'}</button>
            </li>
          ),
        )}
      </ul>
      <form className="conf-agregar" onSubmit={(e) => { e.preventDefault(); hacer(() => guardar(null, nuevo, fila), () => setNuevo('')); }}>
        <input value={nuevo} maxLength={80} onChange={(e) => setNuevo(e.target.value)} placeholder={esProceso ? 'Nuevo proceso' : 'Nueva categoría'} aria-label={esProceso ? 'Nuevo proceso' : `Nueva categoría de ${titulo}`} required />
        {esProceso && Filas({ valor: fila, alCambiar: setFila })}
        <button type="submit" disabled={enviando}>Agregar</button>
      </form>
    </section>
  );
}
