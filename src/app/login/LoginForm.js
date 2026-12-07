'use client';

import { useActionState, useState } from 'react';

// La acción de login llega desde la página (servidor) como prop.
export default function LoginForm({ accionLogin }) {
  const [estado, accion, enviando] = useActionState(accionLogin, null);
  const [verClave, setVerClave] = useState(false);

  return (
    <form action={accion}>
      {estado?.error && <div className="alerta error">{estado.error}</div>}
      <div className="campo">
        <label htmlFor="email">Correo</label>
        <input id="email" name="email" type="email" autoComplete="username" defaultValue={estado?.email ?? ''} required />
      </div>
      <div className="campo">
        <label htmlFor="password">Contraseña</label>
        <div className="campo-clave">
          <input
            id="password"
            name="password"
            type={verClave ? 'text' : 'password'}
            autoComplete="current-password"
            required
          />
          <button
            type="button"
            className="ver-clave"
            onClick={() => setVerClave((v) => !v)}
            aria-label={verClave ? 'Ocultar contraseña' : 'Ver contraseña'}
            title={verClave ? 'Ocultar contraseña' : 'Ver contraseña'}
          >
            {verClave ? (
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                <path d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8M9.9 5.1A9.8 9.8 0 0112 5c5 0 9 4.5 10 7-.4 1-1.3 2.4-2.6 3.7M6.6 6.6C4.4 8 2.9 10 2 12c1 2.5 5 7 10 7 1.7 0 3.3-.5 4.6-1.3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                <path d="M2 12c1-2.5 5-7 10-7s9 4.5 10 7c-1 2.5-5 7-10 7S3 14.5 2 12z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="2" />
              </svg>
            )}
          </button>
        </div>
      </div>
      <button type="submit" disabled={enviando} style={{ width: '100%' }}>
        {enviando ? 'Ingresando…' : 'Ingresar'}
      </button>
    </form>
  );
}
