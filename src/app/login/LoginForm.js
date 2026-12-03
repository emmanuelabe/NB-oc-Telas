'use client';

import { useActionState } from 'react';

// La acción de login llega desde la página (servidor) como prop.
export default function LoginForm({ accionLogin }) {
  const [estado, accion, enviando] = useActionState(accionLogin, null);

  return (
    <form action={accion}>
      {estado?.error && <div className="alerta error">{estado.error}</div>}
      <div className="campo">
        <label htmlFor="email">Correo</label>
        <input id="email" name="email" type="email" autoComplete="username" defaultValue={estado?.email ?? ''} required />
      </div>
      <div className="campo">
        <label htmlFor="password">Contraseña</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required />
      </div>
      <button type="submit" disabled={enviando} style={{ width: '100%' }}>
        {enviando ? 'Ingresando…' : 'Ingresar'}
      </button>
    </form>
  );
}
