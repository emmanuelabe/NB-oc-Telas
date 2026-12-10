'use client';

import { useActionState, useEffect, useRef, useState } from 'react';

const Icono = ({ children }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {children}
  </svg>
);

// La acción de login llega desde la página (servidor) como prop.
export default function LoginForm({ accionLogin }) {
  const [estado, accion, enviando] = useActionState(accionLogin, null);
  const [verClave, setVerClave] = useState(false);
  const [mayusculas, setMayusculas] = useState(false);

  const boton = useRef(null);

  // Avisa si Bloq Mayús está activado mientras se escribe la contraseña.
  const revisarMayusculas = (e) => setMayusculas(Boolean(e.getModifierState?.('CapsLock')));

  // Botón "magnético": cuando el mouse pasa cerca (por cualquier lado), el botón Ingresar se acerca
  // un poco (máx. 8 px). Solo con mouse y si el equipo no pidió menos movimiento.
  useEffect(() => {
    const limitar = (n, max) => Math.max(-max, Math.min(max, n)).toFixed(1);
    const atraer = (e) => {
      const b = boton.current;
      if (!b || e.pointerType !== 'mouse' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const r = b.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      const cerca = Math.abs(dx) < r.width / 2 + 60 && Math.abs(dy) < r.height / 2 + 50;
      b.style.setProperty('--iman-x', `${cerca ? limitar(dx * 0.06, 8) : 0}px`);
      b.style.setProperty('--iman-y', `${cerca ? limitar(dy * 0.18, 6) : 0}px`);
    };
    window.addEventListener('pointermove', atraer, { passive: true });
    return () => window.removeEventListener('pointermove', atraer);
  }, []);

  return (
    <form action={accion}>
      {estado?.error && (
        <div className="alerta error" role="alert">
          {estado.error}
        </div>
      )}
      <div className="campo">
        <label htmlFor="email">Correo</label>
        <div className="login-entrada">
          <Icono>
            <rect x="3" y="5" width="18" height="14" rx="2" />
            <path d="M3 7l9 6 9-6" />
          </Icono>
          <input
            id="email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="username"
            placeholder="nombre@nautyblue.com"
            defaultValue={estado?.email ?? ''}
            required
          />
        </div>
      </div>
      <div className="campo">
        <label htmlFor="password">Contraseña</label>
        <div className="login-entrada">
          <Icono>
            <rect x="4" y="10" width="16" height="11" rx="2" />
            <path d="M8 10V7a4 4 0 018 0v3" />
          </Icono>
          <input
            id="password"
            name="password"
            type={verClave ? 'text' : 'password'}
            autoComplete="current-password"
            onKeyDown={revisarMayusculas}
            onKeyUp={revisarMayusculas}
            onBlur={() => setMayusculas(false)}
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
              <Icono>
                <path d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8M9.9 5.1A9.8 9.8 0 0112 5c5 0 9 4.5 10 7-.4 1-1.3 2.4-2.6 3.7M6.6 6.6C4.4 8 2.9 10 2 12c1 2.5 5 7 10 7 1.7 0 3.3-.5 4.6-1.3" />
              </Icono>
            ) : (
              <Icono>
                <path d="M2 12c1-2.5 5-7 10-7s9 4.5 10 7c-1 2.5-5 7-10 7S3 14.5 2 12z" />
                <circle cx="12" cy="12" r="3" />
              </Icono>
            )}
          </button>
        </div>
        {mayusculas && (
          <p className="login-mayus" role="status">
            <Icono>
              <path d="M12 4l7 8h-4v4H9v-4H5z" />
              <path d="M9 20h6" />
            </Icono>
            Tienes las mayúsculas activadas
          </p>
        )}
      </div>
      <button ref={boton} type="submit" className="login-ingresar" disabled={enviando}>
        {enviando ? 'Ingresando…' : 'Ingresar'}
        {!enviando && (
          <Icono>
            <path d="M5 12h14M13 6l6 6-6 6" />
          </Icono>
        )}
      </button>
    </form>
  );
}
