'use client';

import { useActionState, useState } from 'react';
import { ESTADOS_ORDEN, ESTADOS_EDITABLES, ESTADOS_SOLO_VERIFICADOS, ESTADOS_CON_JUSTIFICACION } from '@/lib/formato';

/**
 * Cambio manual del estado de la orden. Reglas (también se validan en el servidor):
 * - Anulada y Devuelta exigen justificación.
 * - Devuelta y Pendiente por verificación solo después de verificar.
 * - Recibida solo si se verificó y todo cuadró, o desde "Pendiente por verificación" con justificación.
 */
export default function EstadoForm({ accion, estadoActual, verificada, todoBien, minimoJustificacion }) {
  const [estado, accionForm, enviando] = useActionState(accion, null);
  const valores = estado?.valores ?? {};
  const [seleccion, setSeleccion] = useState(valores.estado ?? '');
  // Recibir un pedido que no cuadró (desde "Pendiente por verificación") también exige justificación.
  const recibirSinCuadrar = seleccion === 'RECIBIDA' && !todoBien;
  const exigeJustificacion = ESTADOS_CON_JUSTIFICACION.includes(seleccion) || recibirSinCuadrar;

  const disponible = (valor) => {
    if (valor === estadoActual) return false;
    if (ESTADOS_SOLO_VERIFICADOS.includes(valor) && !verificada) return false;
    if (valor === 'RECIBIDA' && !todoBien && estadoActual !== 'POR_VERIFICAR') return false;
    return true;
  };

  return (
    <form action={accionForm}>
      {estado?.ok && <div className="alerta ok">{estado.mensaje}</div>}
      {estado?.error && <div className="alerta error">{estado.error}</div>}

      <div className="rejilla">
        <div className="campo">
          <label htmlFor="estado">Nuevo estado</label>
          <select id="estado" name="estado" value={seleccion} onChange={(e) => setSeleccion(e.target.value)} required>
            <option value="">Selecciona…</option>
            {ESTADOS_EDITABLES.filter(disponible).map((valor) => (
              <option key={valor} value={valor}>{ESTADOS_ORDEN[valor]}</option>
            ))}
          </select>
          {seleccion === 'DEVUELTA' && <div className="nota">Devuelta es permanente: después no se podrá cambiar.</div>}
          {recibirSinCuadrar && <div className="nota">El pedido no cuadró en la verificación: explica por qué se recibe igual.</div>}
        </div>
        <div className="campo" style={{ gridColumn: 'span 2' }}>
          <label htmlFor="justificacion">{exigeJustificacion ? 'Justificación *' : 'Comentario (opcional)'}</label>
          <textarea
            id="justificacion"
            name="justificacion"
            rows={2}
            maxLength={1000}
            minLength={exigeJustificacion ? minimoJustificacion : undefined}
            required={exigeJustificacion}
            defaultValue={valores.justificacion ?? ''}
            placeholder={
              recibirSinCuadrar
                ? 'Ej.: se acepta aunque llegaron 260 m de 200; producción los necesita.'
                : exigeJustificacion
                  ? 'Explica por qué se anula o se devuelve el pedido.'
                  : ''
            }
          />
        </div>
      </div>
      <button type="submit" disabled={enviando}>{enviando ? 'Guardando…' : 'Cambiar estado'}</button>

      <ul className="nota reglas-estado">
        <li>Anulada y Devuelta necesitan justificación. Devuelta no se puede cambiar después.</li>
        {!verificada && <li>Pendiente por verificación y Devuelta se habilitan cuando el pedido se verifique.</li>}
        {!todoBien && estadoActual !== 'POR_VERIFICAR' && (
          <li>Recibida solo se habilita si el pedido se verificó y todo cuadró, o si está Pendiente por verificación.</li>
        )}
        {!todoBien && estadoActual === 'POR_VERIFICAR' && (
          <li>Para pasarlo a Recibida aunque no cuadró, la justificación es obligatoria.</li>
        )}
      </ul>
    </form>
  );
}
