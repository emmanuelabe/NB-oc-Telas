'use client';

import { useActionState, useState } from 'react';

/** Edita material, subtipo y uso de una tela (Administrador y Compras). */
export default function DatosTelaForm({ accion, tela }) {
  const [estado, accionForm, enviando] = useActionState(accion, null);
  const [abierto, setAbierto] = useState(false);
  const errores = estado?.errores ?? {};

  if (!abierto) {
    return (
      <button type="button" className="secundario pequeno" onClick={() => setAbierto(true)}>
        ✎ Datos{estado?.ok ? ' ✓' : ''}
      </button>
    );
  }
  return (
    <form action={accionForm} className="datos-tela-form" style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
      <select name="material" defaultValue={tela.material ?? ''} aria-label="Material">
        <option value="">Material…</option>
        <option value="PLANO">Plano</option>
        <option value="PUNTO">Punto</option>
        <option value="INDIGO">Índigo</option>
      </select>
      <input name="subtipo" defaultValue={tela.subtipo ?? ''} placeholder="Subtipo" aria-label="Subtipo" style={{ maxWidth: '11rem' }} />
      <input name="uso" defaultValue={tela.uso ?? ''} placeholder="Uso (ej. VESTIDOS)" aria-label="Uso" style={{ maxWidth: '14rem' }} />
      <button type="submit" className="pequeno" disabled={enviando}>{enviando ? '…' : 'Guardar'}</button>
      <button type="button" className="secundario pequeno" onClick={() => setAbierto(false)}>Cerrar</button>
      {(errores.subtipo || errores.uso) && <span className="error-campo">{errores.subtipo ?? errores.uso}</span>}
      {estado?.ok && <span className="nota texto-ok">{estado.mensaje}</span>}
    </form>
  );
}
