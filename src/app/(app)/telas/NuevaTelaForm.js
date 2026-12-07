'use client';

import { useActionState, useEffect, useState } from 'react';

/** Formulario para agregar una tela al catálogo. */
export default function NuevaTelaForm({ accion }) {
  const [estado, accionForm, enviando] = useActionState(accion, null);
  const [abierto, setAbierto] = useState(false);
  const [vista, setVista] = useState(null);
  const valores = estado?.valores ?? {};
  const errores = estado?.errores ?? {};

  // Después de guardar bien se limpia la vista previa (el formulario se limpia solo).
  useEffect(() => {
    if (estado?.ok) setVista(null);
  }, [estado]);

  if (!abierto) {
    return (
      <div style={{ marginBottom: '1rem' }}>
        <button type="button" onClick={() => setAbierto(true)}>+ Agregar tela</button>
        {estado?.ok && <span className="nota texto-ok" style={{ marginLeft: '.6rem' }}>{estado.mensaje}</span>}
      </div>
    );
  }

  return (
    <div className="tarjeta">
      <h2>Agregar tela</h2>
      {estado?.ok && <div className="alerta ok">{estado.mensaje}. Puedes agregar otra.</div>}
      {errores.general && <div className="alerta error">{errores.general}</div>}
      <form action={accionForm}>
        <div className="rejilla">
          <div className="campo">
            <label htmlFor="nt-referencia">Referencia *</label>
            <input id="nt-referencia" name="referencia" defaultValue={valores.referencia ?? ''} placeholder="Ej.: JACQUARD"
              style={{ textTransform: 'uppercase' }} required />
            {errores.referencia && <div className="error-campo">{errores.referencia}</div>}
          </div>
          <div className="campo">
            <label htmlFor="nt-nombre">Nombre *</label>
            <input id="nt-nombre" name="nombre" defaultValue={valores.nombre ?? ''} placeholder="Ej.: Jacquard" required />
            {errores.nombre && <div className="error-campo">{errores.nombre}</div>}
          </div>
          <div className="campo">
            <label htmlFor="nt-color">Color <span className="opcional">(opcional)</span></label>
            <input id="nt-color" name="color" defaultValue={valores.color ?? ''} placeholder="Ej.: Azul" maxLength={60} />
            {errores.color && <div className="error-campo">{errores.color}</div>}
          </div>
          <div className="campo">
            <label htmlFor="nt-foto">Foto <span className="opcional">(opcional)</span></label>
            <input id="nt-foto" name="foto" type="file" accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                const archivo = e.target.files?.[0];
                if (vista) URL.revokeObjectURL(vista);
                setVista(archivo ? URL.createObjectURL(archivo) : null);
              }} />
            {errores.foto && <div className="error-campo">{errores.foto}</div>}
            {vista && <img src={vista} alt="Vista previa" className="vista-nueva-tela" />}
          </div>
        </div>
        <div style={{ display: 'flex', gap: '.5rem' }}>
          <button type="submit" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar tela'}</button>
          <button type="button" className="secundario" onClick={() => { setAbierto(false); setVista(null); }}>Cerrar</button>
        </div>
      </form>
    </div>
  );
}
