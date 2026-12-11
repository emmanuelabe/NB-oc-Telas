'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { formatoDuracion } from '@/lib/corte';
import { NOMBRE_SUBPROCESO, ALERTA_CORRIENDO_HORAS } from '@/lib/trabajo';

/**
 * Aviso que va en todas las pantallas de quien maneja Corte: qué contadores están corriendo ahora,
 * en qué subproceso, con la OP y la referencia de la orden, quiénes están y hace cuánto empezaron.
 * lista: [{ ordenId, op, referencia, tipo, personas, desde }] (de contadoresActivos()).
 */
export default function AvisoContadores({ lista = [], ahoraServidor, salida }) {
  const [ahora, setAhora] = useState(ahoraServidor);
  useEffect(() => {
    setAhora(Date.now());
    const t = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!lista.length) return null;
  return (
    <aside className="aviso-contadores" aria-label="Contadores activos">
      <div className="aviso-contadores-titulo">
        <span className="punto-vivo" aria-hidden="true" />
        <strong>{lista.length === 1 ? '1 contador activo' : `${lista.length} contadores activos`}</strong>
        {salida && <span className="nota">· se pausan solos a las {salida}</span>}
      </div>
      <ul>
        {lista.map((c) => {
          const segundos = Math.max(0, Math.floor((ahora - Date.parse(c.desde)) / 1000));
          const largo = segundos > ALERTA_CORRIENDO_HORAS * 3600;
          return (
            <li key={`${c.ordenId}-${c.tipo}`} className={largo ? 'largo' : undefined}>
              <Link href={`/corte/trabajo/${c.ordenId}#${c.tipo.toLowerCase()}`}>
                <strong>{NOMBRE_SUBPROCESO[c.tipo]}</strong>
                <span>OP {c.op} · Ref. {c.referencia}</span>
                <span className="aviso-personas">{c.personas.join(', ')}</span>
                <span className="tiempo-vivo corriendo" title="Tiempo desde que empezó a correr">{formatoDuracion(segundos)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
