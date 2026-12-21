'use client';

import { useActionState, useRef, useState } from 'react';
import EtiquetaQR from '@/components/EtiquetaQR';
import { escribirNumero } from '@/lib/numeros';
import CampoNumero from '@/components/CampoNumero';

const MAXIMO = 50;

/**
 * Formulario para solicitar QR de rollos sin orden de compra: cada rollo con su propio metraje
 * (opcional). En un solo paso crea los rollos y manda sus stickers a la Brother; antes muestra una
 * advertencia con la vista previa de los stickers que se van a imprimir para que el operador los revise.
 */
export default function SolicitarSinOcForm({ accion, vistaPrevia, tela, saldoSinQr = 0 }) {
  const [estado, enviar, enviando] = useActionState(accion, null);
  const [confirmando, setConfirmando] = useState(false);
  const confirmado = useRef(false);
  const formulario = useRef(null);
  const [cantidad, setCantidad] = useState('1');
  const [metrajes, setMetrajes] = useState(['']);
  const [previa, setPrevia] = useState(null); // stickers de la vista previa (null = cargando)
  // Dónde se imprimen: en la Brother (cola de impresión) o en hoja carta / PDF (otra impresora).
  const [destino, setDestino] = useState('brother');
  const enHoja = destino === 'hoja';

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
      <input type="hidden" name="destino" value={destino} />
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
                <CampoNumero
                  id={`metraje-${i}`}
                  name="metraje"
                  min="0.01"
                  placeholder="Ej.: 50"
                  value={metrajes[i] ?? ''}
                  alCambiar={(v) => cambiarMetraje(i, v)}
                />
              </div>
            ))}
          </div>
        </>
      )}
      {saldoSinQr > 0 && (
        <div className="campo">
          <label htmlFor="origen">¿De dónde salen estos rollos? *</label>
          <select id="origen" name="origen" defaultValue="saldo">
            <option value="saldo">Ya estaban en bodega: son parte de los {escribirNumero(saldoSinQr)} m sin QR</option>
            <option value="nueva">Es tela nueva: no está en esos {escribirNumero(saldoSinQr)} m</option>
          </select>
          <div className="nota">Al escanear cada rollo, sus metros pasan de &quot;sin QR&quot; a &quot;con QR&quot;. Escribe el metraje: sin él no se pueden pasar.</div>
        </div>
      )}
      <div className="campo">
        <label htmlFor="observacion">Motivo <span className="opcional">(opcional)</span></label>
        <input id="observacion" name="observacion" maxLength={300} placeholder="Ej.: rollo que ya estaba en bodega" />
      </div>
      {confirmando ? (
        <div className="confirmar-brother" role="alertdialog" aria-label="Confirmar impresión">
          <strong>⚠ Revisa bien antes de imprimir: {n} sticker{n === 1 ? '' : 's'} {enHoja ? 'en hoja carta / PDF' : 'en la Brother'}</strong>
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
              {enHoja ? 'Sí, solicitar e imprimir en hoja carta / PDF' : 'Sí, solicitar e imprimir'}
            </button>
            <button type="button" className="secundario" onClick={() => setConfirmando(false)}>Cancelar</button>
          </span>
        </div>
      ) : (
        <div className="acciones-sin-oc">
          <button type="submit" disabled={enviando || n === 0} onClick={() => setDestino('brother')}>
            {enviando ? 'Solicitando e imprimiendo…' : 'Solicitar e imprimir en la Brother'}
          </button>
          <button type="submit" className="secundario pequeno" disabled={enviando || n === 0} onClick={() => setDestino('hoja')}>
            📄 o solicitar e imprimir en hoja carta / PDF
          </button>
        </div>
      )}
    </form>
  );
}
