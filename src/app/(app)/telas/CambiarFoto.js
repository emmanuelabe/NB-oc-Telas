'use client';

import { useActionState, useEffect, useRef, useState } from 'react';

/** Botón para cambiar la foto de una tela (solo se muestra a administradores). */
export default function CambiarFoto({ accion }) {
  const [estado, accionForm, enviando] = useActionState(accion, null);
  const [abierto, setAbierto] = useState(false);
  const [vista, setVista] = useState(null);
  const formRef = useRef(null);

  // Al guardar bien, se cierra el formulario.
  useEffect(() => {
    if (estado?.ok) {
      setAbierto(false);
      setVista(null);
      formRef.current?.reset();
    }
  }, [estado]);

  if (!abierto) {
    return (
      <>
        <button type="button" className="secundario pequeno" onClick={() => setAbierto(true)}>Cambiar foto</button>
        {estado?.ok && <span className="nota texto-ok" style={{ marginLeft: '.4rem' }}>{estado.mensaje}</span>}
      </>
    );
  }

  return (
    <form ref={formRef} action={accionForm} className="cambiar-foto">
      {vista && <img src={vista} alt="Vista previa" />}
      <input
        type="file"
        name="foto"
        accept="image/jpeg,image/png,image/webp"
        required
        onChange={(e) => {
          const archivo = e.target.files?.[0];
          if (vista) URL.revokeObjectURL(vista);
          setVista(archivo ? URL.createObjectURL(archivo) : null);
        }}
      />
      {estado?.error && <div className="error-campo">{estado.error}</div>}
      <div style={{ display: 'flex', gap: '.4rem' }}>
        <button type="submit" className="pequeno" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar'}</button>
        <button type="button" className="secundario pequeno" onClick={() => { setAbierto(false); setVista(null); }}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
