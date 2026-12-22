'use client';

import { startTransition, useActionState, useState } from 'react';
import { ESTADOS_ORDEN, TRANSICIONES_MANUALES } from '@/lib/formato';
import TelasRecibidas, { decisionInicial } from './TelasRecibidas';

const AYUDA = {
  PENDIENTE: 'El pedido aún no llega: solo se puede anular. Cuando llegue, el verificador registrará su estado.',
  POR_VERIFICAR: 'El pedido llegó pero no cuadró: decide si se recibe (dirás qué pasó con cada tela) o se devuelve todo.',
};

const EJEMPLOS = {
  ANULADA: 'Ej.: el proveedor canceló el pedido por falta de inventario.',
  RECIBIDA: 'Ej.: se acepta aunque llegaron 260 m de 200; producción los necesita.',
  RECIBIDA_PARCIAL: 'Ej.: se recibe la alpaca roja; el dril azul llegó manchado y se devuelve.',
  DEVUELTA: 'Ej.: la alpaca roja llegó manchada y el proveedor la repone en otro pedido.',
};

/**
 * Cambio manual del estado de la orden. Solo muestra los cambios permitidos
 * desde el estado actual; todos exigen justificación y el resultado es permanente.
 * (El servidor valida las mismas reglas.)
 */
export default function EstadoForm({ accion, estadoActual, puedeParcial, minimoJustificacion, telas = [] }) {
  const [estado, accionForm, enviando] = useActionState(accion, null);
  const valores = estado?.valores ?? {};
  const [seleccion, setSeleccion] = useState(valores.estado ?? '');
  const [respuestas, setRespuestas] = useState(() =>
    Object.fromEntries(telas.map((t) => [t.id, { decision: decisionInicial(t), motivo: t.motivo === 'NO_LLEGO' ? '' : t.motivo ?? '' }])),
  );
  // Al recibir un pedido que no cuadró se responde tela por tela; el estado final sale de ahí.
  const porTela = estadoActual === 'POR_VERIFICAR' && seleccion === 'RECIBIDA';
  const opciones = (TRANSICIONES_MANUALES[estadoActual] ?? []).filter((e) => e !== 'RECIBIDA_PARCIAL' || puedeParcial);

  if (opciones.length === 0) return null;

  // Se envía a mano (sin action) para que, si hay un error, no se borre lo que ya se respondió.
  const enviar = (evento) => {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    startTransition(() => accionForm(datos));
  };

  return (
    <form onSubmit={enviar}>
      {estado?.error && <div className="alerta error">{estado.error}</div>}
      {AYUDA[estadoActual] && <p className="nota" style={{ marginTop: 0 }}>{AYUDA[estadoActual]}</p>}

      <div className="rejilla">
        <div className="campo">
          <label htmlFor="estado">Nuevo estado *</label>
          <select id="estado" name="estado" value={seleccion} onChange={(e) => setSeleccion(e.target.value)} required>
            <option value="">Selecciona…</option>
            {opciones.map((valor) => (
              <option key={valor} value={valor}>{ESTADOS_ORDEN[valor]}</option>
            ))}
          </select>
          {seleccion && (
            <div className="nota">
              {porTela ? 'Lo que guardes es permanente' : `${ESTADOS_ORDEN[seleccion]} es permanente`}: después no se podrá cambiar.
            </div>
          )}
        </div>
        <div className="campo" style={{ gridColumn: 'span 2' }}>
          <label htmlFor="justificacion">Justificación *</label>
          <textarea
            id="justificacion"
            name="justificacion"
            rows={2}
            maxLength={1000}
            minLength={minimoJustificacion}
            required
            defaultValue={valores.justificacion ?? ''}
            placeholder={EJEMPLOS[seleccion] ?? 'Explica por qué cambia el estado del pedido.'}
          />
        </div>
      </div>
      {porTela && (
        <TelasRecibidas
          telas={telas}
          respuestas={respuestas}
          alResponder={(id, cambios) => setRespuestas((r) => ({ ...r, [id]: { ...r[id], ...cambios } }))}
        />
      )}
      <button type="submit" disabled={enviando}>{enviando ? 'Guardando…' : 'Cambiar estado'}</button>
    </form>
  );
}
