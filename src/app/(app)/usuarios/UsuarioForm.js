'use client';

import { useActionState, useState } from 'react';

/** Qué hace cada rol (se muestra debajo de la lista para elegir con claridad). */
const ROLES_FORM = [
  { valor: 'USUARIO', texto: 'Compras', explica: 'Crea las órdenes de compra y ve los pedidos.', clase: 'rol-USUARIO' },
  {
    valor: 'VERIFICADOR',
    texto: 'Verificador',
    explica: 'Recibe los pedidos cuando llegan, revisa metros y rollos, y decide si se aceptan o se devuelven.',
    clase: 'rol-VERIFICADOR',
  },
  { valor: 'CORTE', texto: 'Administrador de corte', explica: 'Maneja las órdenes de corte y los cortadores.', clase: 'rol-CORTE' },
  { valor: 'ADMIN', texto: 'Administrador', explica: 'Entra a todo, también a esta pantalla de usuarios.', clase: 'rol-ADMIN' },
];

export default function UsuarioForm({ accion }) {
  const [estado, accionForm, enviando] = useActionState(accion, null);
  const valores = estado?.valores ?? {};
  const errores = estado?.errores ?? {};
  const [rol, setRol] = useState(valores.rol ?? 'USUARIO');
  const elegido = ROLES_FORM.find((r) => r.valor === rol) ?? ROLES_FORM[0];

  return (
    <form action={accionForm} className="panel form-lateral" aria-labelledby="titulo-nuevo-usuario">
      <h2 id="titulo-nuevo-usuario">Nuevo usuario</h2>
      <p className="intro">La persona cambia la contraseña al entrar por primera vez.</p>
      {estado?.ok && <div className="alerta ok">{estado.mensaje}</div>}
      {estado?.error && <div className="alerta error">{estado.error}</div>}
      <div className="campo">
        <label htmlFor="u-nombre">Nombre</label>
        <input id="u-nombre" name="nombre" defaultValue={valores.nombre ?? ''} required />
        {errores.nombre && <div className="error-campo">{errores.nombre}</div>}
      </div>
      <div className="campo">
        <label htmlFor="u-email">Correo</label>
        <input id="u-email" name="email" type="email" defaultValue={valores.email ?? ''} required />
        {errores.email && <div className="error-campo">{errores.email}</div>}
      </div>
      <div className="campo">
        <label htmlFor="u-password">Contraseña inicial</label>
        <input id="u-password" name="password" type="password" minLength={8} autoComplete="new-password" required />
        {errores.password ? (
          <div className="error-campo">{errores.password}</div>
        ) : (
          <div className="nota">Mínimo 8 caracteres.</div>
        )}
      </div>
      <div className="campo">
        <label htmlFor="u-rol">Rol</label>
        <select id="u-rol" name="rol" value={rol} onChange={(e) => setRol(e.target.value)}>
          {ROLES_FORM.map((r) => (
            <option key={r.valor} value={r.valor}>{r.texto}</option>
          ))}
        </select>
        <p className={`explica-rol ${elegido.clase}`} aria-live="polite">{elegido.explica}</p>
        {errores.rol && <div className="error-campo">{errores.rol}</div>}
      </div>
      <button type="submit" disabled={enviando}>{enviando ? 'Creando…' : 'Crear usuario'}</button>
    </form>
  );
}
