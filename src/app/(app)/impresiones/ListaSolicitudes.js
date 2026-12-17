'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { formatoFechaHora } from '@/lib/formato';
import { reintentarImpresionAction } from '@/modules/etiquetas/actions';

const ICONO = { PENDIENTE: '⏳', IMPRIMIENDO: '🖨', IMPRESA: '✓', ERROR: '⚠' };
const TEXTO = { PENDIENTE: 'Pendiente', IMPRIMIENDO: 'Imprimiendo', IMPRESA: 'Impresa', ERROR: 'Error' };

/** Lista de solicitudes. Mientras haya alguna en la cola, se actualiza sola cada pocos segundos. */
export default function ListaSolicitudes({ solicitudes, enCola, vacio }) {
  const router = useRouter();

  // Al abrir Impresiones se dan por vistos los errores: el aviso del menú se borra.
  useEffect(() => {
    document.cookie = `nb_impresiones_vistas=${Date.now()}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
    router.refresh();
  }, [router]);
  const [pendiente, iniciar] = useTransition();
  const [aviso, setAviso] = useState(null);

  useEffect(() => {
    const t = setInterval(() => router.refresh(), enCola ? 3000 : 15000);
    return () => clearInterval(t);
  }, [enCola, router]);

  const reintentar = (id) =>
    iniciar(async () => {
      const r = await reintentarImpresionAction(id);
      setAviso(r.ok ? null : r.error);
      router.refresh();
    });

  if (!solicitudes.length) return <p className="nota">{vacio}</p>;

  return (
    <div className="tarjeta">
      {aviso && <p className="texto-error" role="alert">{aviso}</p>}
      <ul className="lista-ingresos lista-impresiones">
        {solicitudes.map((s) => (
          <li key={s.id} className={`impresion-${s.estado.toLowerCase()}`}>
            <span>
              <strong>
                {ICONO[s.estado]} #{s.id} · {TEXTO[s.estado]} · {s.cantidad} etiqueta{s.cantidad === 1 ? '' : 's'}
              </strong>
              {s.rollos && ` · ${s.rollos}`}
              {s.ordenes && ` · OC ${s.ordenes}`}
              <span className="nota" style={{ display: 'block' }}>
                Pidió <strong>{s.usuario}</strong> desde {s.equipo} · {formatoFechaHora(s.fecha)}
                {s.terminadaEn && ` · terminó ${formatoFechaHora(s.terminadaEn)}`}
                {s.intentos > 1 && ` · ${s.intentos} intentos`} · {s.impresora}
              </span>
              {s.estado === 'ERROR' && (
                <span className="texto-error" style={{ display: 'block' }}>
                  {s.motivo}
                  {s.detalle && (
                    <details className="nota">
                      <summary>Detalle técnico</summary>
                      {s.detalle}
                    </details>
                  )}
                </span>
              )}
            </span>
            {s.sePuedeReintentar && (
              <button type="button" className="pequeno" disabled={pendiente} onClick={() => reintentar(s.id)}>
                Reintentar
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
