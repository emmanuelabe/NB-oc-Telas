'use client';

import { useActionState, useState } from 'react';

const MAXIMO = 50;

/** Formulario para solicitar QR de rollos sin orden de compra: cada rollo con su propio metraje (opcional). */
export default function SolicitarSinOcForm({ accion }) {
  const [estado, enviar, enviando] = useActionState(accion, null);
  const [cantidad, setCantidad] = useState('1');
  const [metrajes, setMetrajes] = useState(['']);

  const n = Math.min(Math.max(parseInt(cantidad, 10) || 0, 0), MAXIMO);
  const cambiarMetraje = (i, valor) =>
    setMetrajes((anteriores) => {
      const copia = [...anteriores];
      copia[i] = valor;
      return copia;
    });

  return (
    <form action={enviar} className="tarjeta">
      {estado?.error && <div className="alerta error">{estado.error}</div>}
      <div className="rejilla">
        <div className="campo">
          <label htmlFor="cantidad">¿Cuántos rollos? *</label>
          <input
            id="cantidad"
            name="cantidad"
            type="number"
            min="1"
            max={MAXIMO}
            value={cantidad}
            onChange={(e) => setCantidad(e.target.value)}
            required
          />
        </div>
      </div>
      {n > 0 && (
        <>
          <p className="ayuda" style={{ margin: '.75rem 0 .25rem' }}>
            Metraje de cada rollo (m) <span className="opcional">(opcional)</span>
          </p>
          <div className="rejilla">
            {Array.from({ length: n }, (_, i) => (
              <div className="campo" key={i}>
                <label htmlFor={`metraje-${i}`}>Rollo {i + 1}</label>
                <input
                  id={`metraje-${i}`}
                  name="metraje"
                  type="number"
                  min="0.01"
                  step="0.01"
                  inputMode="decimal"
                  placeholder="Ej.: 50"
                  value={metrajes[i] ?? ''}
                  onChange={(e) => cambiarMetraje(i, e.target.value)}
                />
              </div>
            ))}
          </div>
        </>
      )}
      <div className="campo">
        <label htmlFor="observacion">Motivo <span className="opcional">(opcional)</span></label>
        <input id="observacion" name="observacion" maxLength={300} placeholder="Ej.: rollo que ya estaba en bodega" />
      </div>
      <button type="submit" disabled={enviando}>{enviando ? 'Solicitando…' : 'Solicitar QR sin OC'}</button>
    </form>
  );
}
