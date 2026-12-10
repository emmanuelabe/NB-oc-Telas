'use client';

import { useActionState, useState } from 'react';
import { formatoNumero } from '@/lib/formato';

const aNumero = (t) => {
  const s = String(t ?? '').trim().replace(',', '.');
  return s === '' ? null : Number(s);
};

/**
 * Cerrar un rollo que salió a corte: se gastó todo, o se usó una parte (se escriben los metros
 * usados y se calcula con cuántos vuelve a bodega). Si el rollo no tenía metros anotados, se
 * escribe cuántos metros quedaron.
 */
export default function CerrarSalida({ salida, accion }) {
  const [estado, enviar, enviando] = useActionState(accion, null);
  const [modo, setModo] = useState('parte');
  const [usados, setUsados] = useState('');
  const sinMetros = salida.metrosAntes === null;
  const n = aNumero(usados);
  const quedan = !sinMetros && n !== null && !Number.isNaN(n) ? Math.round((salida.metrosAntes - n) * 100) / 100 : null;
  const nombre = `modo-${salida.id}`;

  return (
    <form action={enviar} className="cerrar-salida">
      <input type="hidden" name="salidaId" value={salida.id} />
      <input type="hidden" name="ordenCorteId" value={salida.ordenId} />
      <fieldset>
        <legend className="sr-only">¿Cuánto se usó del rollo {salida.codigo}?</legend>
        <div className="opciones-cierre">
          <label className={modo === 'parte' ? 'elegida' : undefined}>
            <input type="radio" name="modo" value="parte" checked={modo === 'parte'} onChange={() => setModo('parte')} />
            Se usó una parte
          </label>
          <label className={modo === 'todo' ? 'elegida' : undefined}>
            <input type="radio" name="modo" value="todo" checked={modo === 'todo'} onChange={() => setModo('todo')} />
            Se gastó todo
          </label>
        </div>
      </fieldset>

      {modo === 'parte' && (
        <div className="campo">
          <label htmlFor={`usados-${salida.id}`}>{sinMetros ? '¿Cuántos metros quedaron?' : 'Metros usados'}</label>
          <div className="fila-codigo">
            <input
              id={`usados-${salida.id}`}
              name={sinMetros ? 'metrosQuedan' : 'metrosUsados'}
              inputMode="decimal"
              value={usados}
              onChange={(e) => setUsados(e.target.value)}
              placeholder="Ej. 35,5"
              required
              aria-describedby={`quedan-${salida.id}`}
            />
            <span className="unidad">m</span>
          </div>
          <p id={`quedan-${salida.id}`} className={`nota ${quedan !== null && quedan < 0 ? 'texto-error' : ''}`}>
            {sinMetros
              ? 'Este rollo no tenía metros anotados: escribe lo que quedó.'
              : quedan === null
                ? `Salió con ${formatoNumero(salida.metrosAntes)} m.`
                : quedan < 0
                  ? `Son más metros de los que tenía (${formatoNumero(salida.metrosAntes)} m).`
                  : quedan === 0
                    ? 'No queda nada: el rollo se agota.'
                    : `Vuelve a bodega con ${formatoNumero(quedan)} m.`}
          </p>
        </div>
      )}
      {modo === 'todo' && <p className="nota">El rollo queda agotado y sale del inventario.</p>}

      {estado && !estado.ok && <div className="alerta error">{estado.error}</div>}
      <button type="submit" disabled={enviando || (modo === 'parte' && quedan !== null && quedan < 0)}>
        {enviando ? 'Guardando…' : 'Cerrar rollo'}
      </button>
    </form>
  );
}
