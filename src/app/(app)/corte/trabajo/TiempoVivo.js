'use client';

import { useEffect, useState } from 'react';
import { formatoDuracion } from '@/lib/corte';
import { segundosUnion, segundosPersona, resumenTiempos } from '@/lib/trabajo';

/** Hora actual que se actualiza cada segundo mientras `corriendo`. Empieza en null (igual en servidor y navegador). */
export function useAhora(corriendo) {
  const [ahora, setAhora] = useState(null);
  useEffect(() => {
    setAhora(Date.now());
    if (!corriendo) return undefined;
    const t = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [corriendo]);
  return ahora;
}

/**
 * Tiempo de unos tramos ("01:02:05") que corre solo si alguno sigue abierto.
 * modo: 'union' (tiempo del subproceso) o 'persona' (suma de tramos).
 */
export default function TiempoVivo({ tramos = [], modo = 'union', ahoraServidor }) {
  const corriendo = tramos.some((t) => !t.fin);
  const ahora = useAhora(corriendo) ?? ahoraServidor ?? Date.now();
  const s = modo === 'persona' ? segundosPersona(tramos, ahora) : segundosUnion(tramos, ahora);
  return <span className={`tiempo-vivo${corriendo ? ' corriendo' : ''}`}>{formatoDuracion(s)}</span>;
}

/** Los tiempos totales de una orden (suma de los subprocesos, de principio a fin y horas-persona), en vivo. */
export function ResumenVivo({ subprocesos, ahoraServidor }) {
  const corriendo = subprocesos.some((s) => s.tramos.some((t) => !t.fin));
  const ahora = useAhora(corriendo) ?? ahoraServidor ?? Date.now();
  const r = resumenTiempos(subprocesos, ahora);
  return (
    <div className="resumen-trabajo">
      <div>
        <span>Tiempo total (suma de los {subprocesos.length})</span>
        <strong className={corriendo ? 'corriendo' : undefined}>{formatoDuracion(r.suma)}</strong>
      </div>
      <div>
        <span>De principio a fin</span>
        <strong>{formatoDuracion(r.principioAFin)}</strong>
      </div>
      <div>
        <span>Horas-persona</span>
        <strong>{formatoDuracion(r.horasPersona)}</strong>
      </div>
    </div>
  );
}
