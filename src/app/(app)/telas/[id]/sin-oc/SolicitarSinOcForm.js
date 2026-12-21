'use client';

import { useActionState, useRef, useState } from 'react';
import EtiquetaQR from '@/components/EtiquetaQR';

const MAXIMO = 50;

/**
 * Formulario para solicitar QR de rollos sin orden de compra: cada rollo con su propio metraje
 * (opcional). En un solo paso crea los rollos y manda sus stickers a la Brother; antes muestra una
 * advertencia con la vista previa de los stickers que se van a imprimir para que el operador los revise.
 */
export default function SolicitarSinOcForm({ accion, vistaPrevia, tela }) {
  const [estado, enviar, enviando] = useActionState(accion, null);
  const [confirmando, setConfirmando] = useState(false);
  const confirmado = useRef(false);
  const formulario = useRef(null);
  const [cantidad, setCantidad] = useState('1');
  const [metrajes, setMetrajes] = useState(['']);
  const [previa, setPrevia] = useState(null); // stickers de la vista previa (null = cargando)

  const n = Math.min(Math.max(parseInt(cantidad, 10) || 0, 0), MAXIMO);
  const cambiarMetraje = (i, valor) =>
    setMetrajes((anteriores) => {
      const copia = [...anteriores];
      copia[i] = valor;
      return copia;
    });

  return (
    <form
      ref={formulario}
      action={enviar}
      className="tarjeta"
      onSubmit={(e) => {
        if (confirmado.current) {
          confirmado.current = false;
          return;
        }
        e.preventDefault();
        setConfirmando(true);
        setPrevia(null);
        vistaPrevia(n, metrajes.slice(0, n))
          .then(setPrevia)
          .catch(() => setPrevia([]));
      }}
    >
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
      {confirmando ? (
        <div className="confirmar-brother" role="alertdialog" aria-label="Confirmar impresión">
          <strong>⚠ Revisa bien antes de imprimir: {n} sticker{n === 1 ? '' : 's'} en la Brother</strong>
          {previa === null ? (
            <span className="nota">Cargando vista previa de los stickers…</span>
          ) : previa.length > 0 ? (
            <span className="vista-previa-stickers">
              {previa.map((e) => (
                <EtiquetaQR key={e.codigo} svg={e.svg} barras={e.barras} codigo={e.codigo} tipo={e.tipo} color={e.color} lineas={e.lineas} />
              ))}
            </span>
          ) : (
            <span className="resumen-impresion">
              <span className="resumen-impresion-tela">
                <strong>{tela}</strong>: {n} rollo{n === 1 ? '' : 's'} nuevo{n === 1 ? '' : 's'} con QR sin OC
              </span>
            </span>
          )}
          <span className="acciones-confirmar">
            <button
              type="button"
              autoFocus
              onClick={() => {
                setConfirmando(false);
                confirmado.current = true;
                formulario.current?.requestSubmit();
              }}
            >
              Sí, solicitar e imprimir
            </button>
            <button type="button" className="secundario" onClick={() => setConfirmando(false)}>Cancelar</button>
          </span>
        </div>
      ) : (
        <button type="submit" disabled={enviando || n === 0}>{enviando ? 'Solicitando e imprimiendo…' : 'Solicitar e imprimir en la Brother'}</button>
      )}
    </form>
  );
}
