'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { solicitarImpresionAction, estadoImpresionAction, reintentarImpresionAction } from '@/modules/etiquetas/actions';

const CADA = 1500; // ms entre consultas del estado de la solicitud
const MAXIMO_ESPERA = 15 * 60 * 1000; // deja de consultar a los 15 minutos (sigue en el menú Impresiones)

/** Etiquetas que se ven en la página, con los datos que necesita la Brother. */
const etiquetasEnPantalla = () =>
  [...document.querySelectorAll('.hoja-etiquetas .etiqueta-qr[data-codigo]')].map((el) => ({
    codigo: el.dataset.codigo,
    tipo: el.dataset.tipo || '',
    color: el.dataset.color || '',
    lineas: JSON.parse(el.dataset.lineas || '[]'),
  }));

const plural = (n, palabra) => `${n} ${palabra}${n === 1 ? '' : 's'}`;

/**
 * Botón de imprimir. Para las etiquetas de los rollos primero pregunta dónde:
 * - Brother QL-800: crea una solicitud de impresión. Sirve desde cualquier celular o PC: el
 *   computador que tiene la Brother la recibe y la imprime solo. Aquí se ve en vivo en qué va
 *   (pendiente, imprimiendo, impresa o el motivo del error, con Reintentar).
 * - Hoja carta: abre la ventana de impresión del navegador (varias por hoja, o PDF).
 * Con `simple` abre directo la ventana de impresión (para hojas que no son etiquetas).
 */
export default function BotonImprimir({ texto = 'Imprimir etiquetas', simple = false }) {
  const [eligiendo, setEligiendo] = useState(false);
  // { enviando } | { id, estado, antes, cantidad, motivo } | { error }
  const [solicitud, setSolicitud] = useState(null);
  const inicio = useRef(0);

  const id = solicitud?.id;
  const enCurso = solicitud?.enviando || solicitud?.estado === 'PENDIENTE' || solicitud?.estado === 'IMPRIMIENDO';

  // Mientras la solicitud está en la cola, se consulta su estado cada poco.
  const [vuelta, setVuelta] = useState(0);
  useEffect(() => {
    if (!id || !enCurso) return undefined;
    if (Date.now() - inicio.current > MAXIMO_ESPERA) {
      setSolicitud((s) => ({ ...s, estado: 'ESPERA_LARGA' }));
      return undefined;
    }
    let vivo = true;
    const t = setTimeout(async () => {
      try {
        const r = await estadoImpresionAction(id);
        if (!vivo) return;
        setSolicitud((s) => (r.ok ? { ...s, ...r } : { error: r.error }));
      } catch {
        /* sin conexión por un momento: se vuelve a consultar */
      }
      if (vivo) setVuelta((v) => v + 1);
    }, CADA);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [id, enCurso, vuelta]);

  const hojaCarta = () => {
    setEligiendo(false);
    window.print();
  };

  const brother = async () => {
    setEligiendo(false);
    const etiquetas = etiquetasEnPantalla();
    if (!etiquetas.length) {
      setSolicitud({ error: 'No hay etiquetas para imprimir.' });
      return;
    }
    setSolicitud({ enviando: true });
    try {
      const r = await solicitarImpresionAction(etiquetas);
      inicio.current = Date.now();
      setSolicitud(r.ok ? { id: r.id, estado: 'PENDIENTE', antes: 0, cantidad: etiquetas.length } : { error: r.error });
    } catch {
      setSolicitud({ error: 'No hay conexión con el servidor: revisa el internet de este equipo.' });
    }
  };

  const reintentar = async () => {
    const r = await reintentarImpresionAction(id).catch(() => ({ ok: false, error: 'No hay conexión con el servidor.' }));
    inicio.current = Date.now();
    setSolicitud((s) => (r.ok ? { ...s, estado: 'PENDIENTE', motivo: null, antes: 0 } : { ...s, motivo: r.error }));
  };

  if (simple) {
    return (
      <button type="button" onClick={() => window.print()}>
        🖨 {texto}
      </button>
    );
  }

  return (
    <span className="boton-imprimir">
      <button type="button" onClick={() => setEligiendo((v) => !v)} aria-expanded={eligiendo} disabled={solicitud?.enviando}>
        🖨 {solicitud?.enviando ? 'Enviando…' : texto}
      </button>
      {eligiendo && (
        <span className="opciones-imprimir">
          <button type="button" onClick={brother}>
            🏷 Brother QL-800 · etiquetas de rollos
            <small>Se envía al computador de la Brother y sale de una vez, una etiqueta por rollo</small>
          </button>
          <button type="button" className="secundario" onClick={hojaCarta}>
            📄 Hoja carta
            <small>Varias etiquetas por hoja, en la impresora normal o como PDF</small>
          </button>
        </span>
      )}
      <EstadoSolicitud solicitud={solicitud} onReintentar={reintentar} />
    </span>
  );
}

/** Lo que ve quien pidió la impresión, en vivo. */
function EstadoSolicitud({ solicitud: s, onReintentar }) {
  if (!s || s.enviando) return null;
  if (s.error) return <span className="texto-error" role="alert">⚠ No se pudo pedir la impresión. {s.error}</span>;
  const ver = <Link href="/impresiones">Ver solicitudes</Link>;
  const n = `Solicitud #${s.id}`;
  switch (s.estado) {
    case 'PENDIENTE':
      return (
        <span className="nota" role="status">
          ⏳ {n} enviada al computador de la Brother.{' '}
          {s.antes > 0 ? `Hay ${plural(s.antes, 'solicitud')} antes.` : 'Esperando turno…'}
        </span>
      );
    case 'IMPRIMIENDO':
      return <span className="nota" role="status">🖨 {n}: imprimiendo {plural(s.cantidad, 'etiqueta')}…</span>;
    case 'IMPRESA':
      return <span className="nota" role="status">✓ {n}: {plural(s.cantidad, 'etiqueta')} {s.cantidad === 1 ? 'impresa' : 'impresas'} en la Brother.</span>;
    case 'ERROR':
      return (
        <span className="texto-error" role="alert">
          ⚠ {n}: no se pudo imprimir. {s.motivo}{' '}
          <button type="button" className="pequeno" onClick={onReintentar}>Reintentar</button> {ver}
        </span>
      );
    default:
      return <span className="nota">{n} sigue en la cola. Revisa en qué va en {ver}.</span>;
  }
}
