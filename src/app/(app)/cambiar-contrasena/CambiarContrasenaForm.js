'use client';

import { useActionState } from 'react';

export default function CambiarContrasenaForm({ accion, temporal }) {
  const [estado, accionForm, enviando] = useActionState(accion, null);
  const errores = estado?.errores ?? {};

  return (
    <form action={accionForm}>
      <div className="campo">
        <label htmlFor="actual">{temporal ? 'Contraseña temporal *' : 'Contraseña actual *'}</label>
        <input id="actual" name="actual" type="password" autoComplete="current-password" required />
        {errores.actual && <div className="error-campo">{errores.actual}</div>}
      </div>
      <div className="campo">
        <label htmlFor="nueva">Nueva contraseña *</label>
        <input id="nueva" name="nueva" type="password" autoComplete="new-password" minLength={8} required />
        {errores.nueva ? (
          <div className="error-campo">{errores.nueva}</div>
        ) : (
          <div className="nota">Mínimo 8 caracteres.</div>
        )}
      </div>
      <div className="campo">
        <label htmlFor="confirmar">Repite la nueva contraseña *</label>
        <input id="confirmar" name="confirmar" type="password" autoComplete="new-password" minLength={8} required />
        {errores.confirmar && <div className="error-campo">{errores.confirmar}</div>}
      </div>
      <button type="submit" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar nueva contraseña'}</button>
    </form>
  );
}
