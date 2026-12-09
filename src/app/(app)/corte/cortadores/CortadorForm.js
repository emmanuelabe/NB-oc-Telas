'use client';

import { useActionState } from 'react';

/** Formulario para registrar o editar un cortador. */
export default function CortadorForm({ accion, inicial = {}, textoBoton = 'Guardar' }) {
  const [estado, accionForm, enviando] = useActionState(accion, null);
  const valores = estado?.valores ?? inicial;
  const errores = estado?.errores ?? {};

  return (
    // key: al registrar uno, el formulario queda limpio para el siguiente.
    <form action={accionForm} key={estado?.ok ? estado.mensaje : 'form'}>
      {estado?.ok && estado.mensaje && <div className="alerta ok">{estado.mensaje}</div>}

      <div className="rejilla">
        <div className="campo">
          <label htmlFor="nombre">Nombre completo *</label>
          <input id="nombre" name="nombre" maxLength={120} defaultValue={valores.nombre ?? ''} required autoComplete="off" />
          {errores.nombre && <div className="error-campo">{errores.nombre}</div>}
        </div>
        <div className="campo">
          <label htmlFor="cargo">Cargo *</label>
          <input id="cargo" name="cargo" maxLength={80} defaultValue={valores.cargo ?? ''} required
            placeholder="Ej.: Cortador, Auxiliar de corte" list="cargos-corte" autoComplete="off" />
          <datalist id="cargos-corte">
            <option value="Cortador" />
            <option value="Auxiliar de corte" />
            <option value="Tendedor" />
            <option value="Supervisor de corte" />
          </datalist>
          {errores.cargo && <div className="error-campo">{errores.cargo}</div>}
        </div>
        <div className="campo">
          <label htmlFor="documento">Documento de identidad *</label>
          <input id="documento" name="documento" maxLength={25} defaultValue={valores.documento ?? ''} required
            inputMode="numeric" placeholder="Ej.: 1023456789" autoComplete="off" />
          {errores.documento ? (
            <div className="error-campo">{errores.documento}</div>
          ) : (
            <div className="nota">Sin puntos ni espacios (si los pones, se quitan solos).</div>
          )}
        </div>
      </div>
      <button type="submit" disabled={enviando}>{enviando ? 'Guardando…' : textoBoton}</button>
    </form>
  );
}
