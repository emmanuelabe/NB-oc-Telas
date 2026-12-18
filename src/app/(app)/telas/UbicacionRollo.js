'use client';

import { useActionState, useState } from 'react';

/** Ubicación en bodega de un rollo con QR; quien puede editarla la cambia aquí mismo. */
export default function UbicacionRollo({ accion, ubicacion, editable }) {
  const [estado, accionForm, enviando] = useActionState(accion, null);
  const [editando, setEditando] = useState(false);
  if (!editable) return ubicacion ?? '—';
  if (!editando) {
    return (
      <button type="button" className="enlace" onClick={() => setEditando(true)} title="Cambiar la ubicación">
        {ubicacion ?? 'Poner ubicación'}{estado?.ok ? ' ✓' : ''}
      </button>
    );
  }
  return (
    <form action={async (fd) => { await accionForm(fd); setEditando(false); }} style={{ display: 'flex', gap: '.3rem' }}>
      <input name="ubicacion" defaultValue={ubicacion ?? ''} placeholder="Ej.: G3" maxLength={60}
        style={{ width: '6.5rem', textTransform: 'uppercase' }} autoFocus />
      <button type="submit" className="pequeno" disabled={enviando}>OK</button>
    </form>
  );
}
