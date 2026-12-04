'use client';

import { useActionState } from 'react';

export default function UsuarioForm({ accion }) {
  const [estado, accionForm, enviando] = useActionState(accion, null);
  const valores = estado?.valores ?? {};
  const errores = estado?.errores ?? {};

  return (
    <form action={accionForm}>
      {estado?.ok && <div className="alerta ok">{estado.mensaje}</div>}
      <div className="rejilla">
        <div className="campo">
          <label htmlFor="u-nombre">Nombre *</label>
          <input id="u-nombre" name="nombre" defaultValue={valores.nombre ?? ''} required />
          {errores.nombre && <div className="error-campo">{errores.nombre}</div>}
        </div>
        <div className="campo">
          <label htmlFor="u-email">Correo *</label>
          <input id="u-email" name="email" type="email" defaultValue={valores.email ?? ''} required />
          {errores.email && <div className="error-campo">{errores.email}</div>}
        </div>
        <div className="campo">
          <label htmlFor="u-password">Contraseña inicial *</label>
          <input id="u-password" name="password" type="password" minLength={8} autoComplete="new-password" required />
          {errores.password ? (
            <div className="error-campo">{errores.password}</div>
          ) : (
            <div className="nota">La persona la cambiará al entrar por primera vez.</div>
          )}
        </div>
        <div className="campo">
          <label htmlFor="u-rol">Rol</label>
          <select id="u-rol" name="rol" defaultValue={valores.rol ?? 'USUARIO'}>
            <option value="USUARIO">Compras (crea órdenes)</option>
            <option value="VERIFICADOR">Verificador (recibe pedidos)</option>
            <option value="ADMIN">Administrador</option>
          </select>
        </div>
      </div>
      <button type="submit" disabled={enviando}>{enviando ? 'Creando…' : 'Crear usuario'}</button>
    </form>
  );
}
