'use client';

import { useActionState } from 'react';

/** Formulario reutilizable para crear o editar un proveedor. */
export default function ProveedorForm({ accion, inicial = {}, textoBoton = 'Guardar' }) {
  const [estado, accionForm, enviando] = useActionState(accion, null);
  const valores = estado?.valores ?? inicial;
  const errores = estado?.errores ?? {};

  return (
    <form action={accionForm}>
      {estado?.ok && estado.mensaje && <div className="alerta ok">{estado.mensaje}</div>}
      {errores.contacto && <div className="alerta error">{errores.contacto}</div>}

      <div className="rejilla">
        <div className="campo">
          <label htmlFor="nombre">Nombre *</label>
          <input id="nombre" name="nombre" defaultValue={valores.nombre ?? ''} required />
          {errores.nombre && <div className="error-campo">{errores.nombre}</div>}
        </div>
        <div className="campo">
          <label htmlFor="telefono">Teléfono</label>
          <input id="telefono" name="telefono" type="tel" defaultValue={valores.telefono ?? ''} />
          {errores.telefono && <div className="error-campo">{errores.telefono}</div>}
        </div>
        <div className="campo">
          <label htmlFor="correo">Correo</label>
          <input id="correo" name="correo" type="email" defaultValue={valores.correo ?? ''} />
          {errores.correo && <div className="error-campo">{errores.correo}</div>}
        </div>
      </div>
      <p style={{ fontSize: '.8rem', color: 'var(--gris)', marginTop: 0 }}>
        Debe tener al menos un medio de contacto: teléfono o correo.
      </p>
      <button type="submit" disabled={enviando}>{enviando ? 'Guardando…' : textoBoton}</button>
    </form>
  );
}
