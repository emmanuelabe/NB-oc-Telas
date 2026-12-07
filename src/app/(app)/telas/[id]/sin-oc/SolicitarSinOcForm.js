'use client';

import { useActionState } from 'react';

/** Formulario para solicitar QR de rollos sin orden de compra. */
export default function SolicitarSinOcForm({ accion }) {
  const [estado, enviar, enviando] = useActionState(accion, null);
  return (
    <form action={enviar} className="tarjeta">
      {estado?.error && <div className="alerta error">{estado.error}</div>}
      <div className="rejilla">
        <div className="campo">
          <label htmlFor="cantidad">¿Cuántos rollos? *</label>
          <input id="cantidad" name="cantidad" type="number" min="1" max="50" defaultValue="1" required />
        </div>
        <div className="campo">
          <label htmlFor="metraje">Metraje de cada rollo (m) <span className="opcional">(opcional)</span></label>
          <input id="metraje" name="metraje" type="number" min="0.01" step="0.01" inputMode="decimal" placeholder="Ej.: 50" />
        </div>
      </div>
      <div className="campo">
        <label htmlFor="observacion">Motivo <span className="opcional">(opcional)</span></label>
        <input id="observacion" name="observacion" maxLength={300} placeholder="Ej.: rollo que ya estaba en bodega" />
      </div>
      <button type="submit" disabled={enviando}>{enviando ? 'Solicitando…' : 'Solicitar QR sin OC'}</button>
    </form>
  );
}
