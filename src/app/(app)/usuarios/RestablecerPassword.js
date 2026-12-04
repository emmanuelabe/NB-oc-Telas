'use client';

import { useActionState, useState } from 'react';

/** Genera una contraseña temporal fácil de dictar (sin letras que se confunden como l, 1, O, 0). */
function generarTemporal() {
  const letras = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const valores = crypto.getRandomValues(new Uint32Array(10));
  return Array.from(valores, (v) => letras[v % letras.length]).join('');
}

/** Botón para que el administrador asigne una contraseña temporal a un usuario. */
export default function RestablecerPassword({ accion, nombre }) {
  const [estado, accionForm, enviando] = useActionState(accion, null);
  const [abierto, setAbierto] = useState(false);
  const [temporal, setTemporal] = useState('');

  if (estado?.ok) {
    return <div className="alerta ok" style={{ margin: 0, textAlign: 'left' }}>{estado.mensaje}</div>;
  }

  if (!abierto) {
    return (
      <button type="button" className="secundario pequeno" onClick={() => { setAbierto(true); setTemporal(generarTemporal()); }}>
        Restablecer contraseña
      </button>
    );
  }

  return (
    <form action={accionForm} className="restablecer" aria-label={`Restablecer contraseña de ${nombre}`}>
      <label htmlFor={`temporal-${nombre}`}>Contraseña temporal para {nombre}</label>
      <div style={{ display: 'flex', gap: '.35rem' }}>
        <input id={`temporal-${nombre}`} name="temporal" value={temporal} onChange={(e) => setTemporal(e.target.value)}
          minLength={8} required autoComplete="off" />
        <button type="button" className="secundario pequeno" onClick={() => setTemporal(generarTemporal())} title="Generar otra">
          ↻
        </button>
      </div>
      {estado?.error && <div className="error-campo">{estado.error}</div>}
      <div style={{ display: 'flex', gap: '.35rem', marginTop: '.4rem' }}>
        <button type="submit" className="pequeno" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar'}</button>
        <button type="button" className="secundario pequeno" onClick={() => setAbierto(false)}>Cancelar</button>
      </div>
    </form>
  );
}
