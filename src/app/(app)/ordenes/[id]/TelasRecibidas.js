'use client';

import { DECISIONES_TELA, definirPedido, metrosRollos } from '@/lib/reglas';
import { ESTADOS_ORDEN, MOTIVOS_DEVOLUCION, formatoMoneda, formatoNumero } from '@/lib/formato';

const MOTIVOS = Object.entries(MOTIVOS_DEVOLUCION).filter(([valor]) => valor !== 'NO_LLEGO');

/** Respuesta que se propone según lo que se anotó al llegar ('' = hay que decidirla). */
export function decisionInicial(tela) {
  if (tela.resultado === 'ACEPTADA') return 'SE_QUEDA';
  return !tela.rollos.length && (!tela.motivo || tela.motivo === 'NO_LLEGO') ? 'NO_LLEGO' : '';
}

/**
 * Al pasar a Recibida un pedido "Pendiente por verificación": qué pasó con cada tela.
 * Muestra cómo queda el pedido y cuánto se paga antes de guardar.
 */
export default function TelasRecibidas({ telas, respuestas, alResponder }) {
  const { lineas, completo, algunaSeQueda, estado, valorAPagar } = definirPedido(telas, telas.map((t) => respuestas[t.id]?.decision ?? ''));
  return (
    <div className="devolucion" style={{ marginBottom: '1rem' }}>
      <h3>¿Qué pasó con cada tela?</h3>
      <p className="nota" style={{ marginTop: 0 }}>Solo se pagan y entran al inventario las telas que se quedan.</p>
      {telas.map((t, i) => {
        const { decision = '', motivo = '' } = respuestas[t.id] ?? {};
        const { llegados } = metrosRollos(t.rollos);
        const hayRollos = t.rollos.length > 0;
        const opciones = [
          ['SE_QUEDA', hayRollos, 'No se registraron rollos de esta tela'],
          ['DEVUELTA', true, ''],
          ['NO_LLEGO', !hayRollos, 'Tiene rollos registrados en la llegada'],
        ];
        return (
          <div className="campo" key={t.id} role="group" aria-label={t.nombre}>
            <strong>{t.nombre}</strong>
            <div className="nota">
              Pedido: {formatoNumero(t.metraje)} m ·{' '}
              {hayRollos ? `Llegó: ${formatoNumero(llegados)} m en ${t.rollos.length} rollo(s)` : 'Sin rollos registrados'}
              {t.motivo && ` · Al llegar: ${MOTIVOS_DEVOLUCION[t.motivo]}`}
              {t.detalle && ` (${t.detalle})`}
            </div>
            <div className="opciones" style={{ margin: '.35rem 0' }}>
              {opciones.map(([valor, permitida, porQueNo]) => (
                <label
                  key={valor}
                  className={`opcion ${decision === valor ? `activa ${valor === 'SE_QUEDA' ? 'ACEPTADA' : 'DEVUELTA'}` : ''} ${permitida ? '' : 'deshabilitada'}`}
                  title={permitida ? '' : porQueNo}
                >
                  <input
                    type="radio"
                    name={`tela_${t.id}`}
                    value={valor}
                    required
                    checked={decision === valor}
                    disabled={!permitida}
                    onChange={() => alResponder(t.id, { decision: valor })}
                  />
                  {DECISIONES_TELA[valor]}
                </label>
              ))}
            </div>
            {decision === 'DEVUELTA' && (
              <select
                name={`motivo_${t.id}`}
                aria-label={`Por qué se devolvió ${t.nombre}`}
                required
                value={motivo}
                onChange={(e) => alResponder(t.id, { motivo: e.target.value })}
              >
                <option value="">¿Por qué se devolvió? *</option>
                {MOTIVOS.map(([valor, texto]) => (
                  <option key={valor} value={valor}>{texto}</option>
                ))}
              </select>
            )}
            {decision && (
              <div className="nota">
                Se paga: <strong>{formatoMoneda(lineas[i].valor)}</strong>
                {lineas[i].incompleta && ` (llegó incompleta: solo los ${formatoNumero(lineas[i].metros)} m que se quedan)`}
              </div>
            )}
          </div>
        );
      })}
      {completo &&
        (algunaSeQueda ? (
          <div className="alerta ok" style={{ marginBottom: 0 }}>
            El pedido queda como <strong>{ESTADOS_ORDEN[estado]}</strong> y se paga <strong>{formatoMoneda(valorAPagar)}</strong>.
          </div>
        ) : (
          <div className="alerta error" style={{ marginBottom: 0 }}>
            Ninguna tela se queda: en <strong>Nuevo estado</strong> escoge <strong>Devuelta</strong>.
          </div>
        ))}
    </div>
  );
}
