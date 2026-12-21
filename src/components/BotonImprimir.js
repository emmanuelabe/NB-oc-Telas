'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { solicitarImpresionAction, estadoImpresionAction, reintentarImpresionAction } from '@/modules/etiquetas/actions';

const CADA = 800; // ms entre consultas del estado de la solicitud
const MAXIMO_ESPERA = 15 * 60 * 1000; // deja de consultar a los 15 minutos (sigue en el menú Impresiones)

/** Datos de una etiqueta en pantalla (los que necesita la Brother). */
export const datosEtiqueta = (el) => ({
  codigo: el.dataset.codigo,
  tipo: el.dataset.tipo || '',
  color: el.dataset.color || '',
  lineas: JSON.parse(el.dataset.lineas || '[]'),
});

/** Etiquetas que se ven en la página. */
const etiquetasEnPantalla = () => [...document.querySelectorAll('.hoja-etiquetas .etiqueta-qr[data-codigo]')].map(datosEtiqueta);

const plural = (n, palabra) => `${n} ${palabra}${n === 1 ? '' : 's'}`;

/**
 * Botón de imprimir de las hojas de etiquetas QR de los rollos:
 * - "Imprimir en la Brother": primero pregunta "¿Seguro…?" y, si acepta, crea la solicitud. Sirve
 *   desde cualquier celular o PC: el computador que tiene la Brother la recibe y la imprime solo.
 * - "o en hoja carta / PDF": abre la ventana de impresión del navegador (varias por hoja).
 * Con `simple` abre directo la ventana de impresión (para hojas que no son etiquetas).
 * Con `preguntarAlEntrar` la pregunta de la Brother sale apenas se abre la página (después de verificar).
 * Con `solicitudInicial` (id de una solicitud ya creada en el servidor, o 'error') muestra en vivo en qué
 * va, sin volver a preguntar: así QR sin OC solicita e imprime en un solo paso.
 * Con `sinBotonBrother` no se muestra el botón de la Brother (solo el estado), salvo para reintentar
 * si no se pudo mandar: en QR sin OC el único botón es "Solicitar e imprimir en la Brother".
 */
export default function BotonImprimir({ texto = 'Imprimir', simple = false, preguntarAlEntrar = false, solicitudInicial = null, sinBotonBrother = false }) {
  if (simple) {
    return (
      <button type="button" onClick={() => window.print()}>
        🖨 {texto}
      </button>
    );
  }
  return (
    <span className="boton-imprimir">
      <ImprimirEnBrother
        obtenerEtiquetas={etiquetasEnPantalla}
        preguntarAlEntrar={preguntarAlEntrar}
        solicitudInicial={solicitudInicial}
        sinBoton={sinBotonBrother}
      />
      <button type="button" className="secundario pequeno" onClick={() => window.print()}>
        📄 o imprimir en hoja carta / PDF
      </button>
    </span>
  );
}

/**
 * Botón "Imprimir en la Brother" con su pregunta de confirmación y el estado en vivo de la solicitud.
 * @param obtenerEtiquetas () => [{ codigo, tipo, color, lineas }]
 */
export function ImprimirEnBrother({ obtenerEtiquetas, preguntarAlEntrar = false, textoBoton = 'Imprimir en la Brother', solicitudInicial = null, sinBoton = false }) {
  const [confirmando, setConfirmando] = useState(null); // etiquetas a imprimir mientras se pregunta
  // { enviando } | { id, estado, antes, cantidad, motivo } | { error }
  const [solicitud, setSolicitud] = useState(() =>
    solicitudInicial === 'error'
      ? { error: 'Los QR quedaron creados, pero no se pudieron mandar a la Brother: toca el botón para intentarlo otra vez.' }
      : solicitudInicial
        ? { id: solicitudInicial, estado: 'PENDIENTE', antes: 0, cantidad: 0 }
        : null,
  );
  const inicio = useRef(solicitudInicial ? Date.now() : 0);
  const botonSi = useRef(null);

  const preguntar = () => {
    const etiquetas = obtenerEtiquetas();
    if (!etiquetas.length) setSolicitud({ error: 'No hay etiquetas para imprimir.' });
    else setConfirmando(etiquetas);
  };

  useEffect(() => {
    if (preguntarAlEntrar) preguntar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preguntarAlEntrar]);
  useEffect(() => {
    if (confirmando) botonSi.current?.focus();
  }, [confirmando]);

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

  const imprimir = async () => {
    const etiquetas = confirmando;
    setConfirmando(null);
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

  return (
    <span className="imprimir-brother">
      {(!sinBoton || solicitud?.error || solicitud?.enviando || confirmando) && (
        <button type="button" onClick={preguntar} disabled={solicitud?.enviando || Boolean(confirmando)}>
          🏷 {solicitud?.enviando ? 'Enviando…' : sinBoton ? 'Intentar otra vez en la Brother' : textoBoton}
        </button>
      )}
      {confirmando && (
        <span className="confirmar-brother" role="alertdialog" aria-label="Confirmar impresión">
          <strong>⚠ Revisa bien antes de imprimir: {plural(confirmando.length, 'sticker')} en la Brother</strong>
          <ResumenEtiquetas etiquetas={confirmando} />
          <span className="acciones-confirmar">
            <button type="button" ref={botonSi} onClick={imprimir}>Sí, imprimir</button>
            <button type="button" className="secundario" onClick={() => setConfirmando(null)}>Cancelar</button>
          </span>
        </span>
      )}
      <EstadoSolicitud solicitud={solicitud} onReintentar={reintentar} />
    </span>
  );
}

const MAXIMO_LISTA = 8;

/**
 * Advertencia antes de imprimir: cuántos stickers por tela y color, y la lista de rollos con lo que
 * dice cada sticker (ID, metros…), para que el operador se fije bien en qué está imprimiendo.
 */
export function ResumenEtiquetas({ etiquetas }) {
  const grupos = new Map();
  for (const e of etiquetas) {
    const clave = [e.tipo, e.color].filter(Boolean).join(' · ') || 'Sin tela';
    grupos.set(clave, (grupos.get(clave) ?? 0) + 1);
  }
  const lista = etiquetas.slice(0, MAXIMO_LISTA);
  return (
    <span className="resumen-impresion">
      <span>
        {[...grupos].map(([tela, n]) => (
          <span key={tela} className="resumen-impresion-tela">
            <strong>{tela}</strong>: {plural(n, 'sticker')}
          </span>
        ))}
      </span>
      <span className="resumen-impresion-lista">
        {lista.map((e, i) => (
          <span key={`${e.codigo}-${i}`}>
            <strong>{e.codigo}</strong>
            {(e.lineas ?? []).filter((l) => l && !l.includes(e.codigo)).length > 0 && ` · ${e.lineas.filter((l) => l && !l.includes(e.codigo)).join(' · ')}`}
          </span>
        ))}
        {etiquetas.length > lista.length && <span className="nota">… y {plural(etiquetas.length - lista.length, 'sticker')} más</span>}
      </span>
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
