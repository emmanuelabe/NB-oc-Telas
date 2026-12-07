'use client';

import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { formatoFechaHora } from '@/lib/formato';

const PAUSA_TRAS_LEER = 2000; // ms: evita contar dos veces el mismo rollo con la cámara

/** Pitido corto y vibración para confirmar el escaneo en el celular. */
function avisar(bien) {
  try {
    navigator.vibrate?.(bien ? 80 : [60, 60, 60]);
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    osc.frequency.value = bien ? 880 : 220;
    osc.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.12);
    osc.onended = () => ctx.close();
  } catch {
    /* sin sonido: no pasa nada */
  }
}

/**
 * Lector con la cámara: usa el lector del navegador (BarcodeDetector) si existe;
 * si no, la librería jsQR. Llama a onLeer(texto) con cada código encontrado.
 */
function Camara({ onLeer, pausado }) {
  const video = useRef(null);
  const lienzo = useRef(null);
  const pausadoRef = useRef(pausado);
  const [error, setError] = useState('');
  pausadoRef.current = pausado;

  useEffect(() => {
    let flujo = null;
    let temporizador = null;
    let activo = true;

    async function iniciar() {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setError(
          'El navegador solo deja usar la cámara si la página se abre con https:// (o en el mismo computador con localhost). ' +
            'Abre la página con "npm run dev:https" (ver README).',
        );
        return;
      }
      try {
        flujo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      } catch {
        setError('No se pudo abrir la cámara. Revisa que le diste permiso al navegador.');
        return;
      }
      if (!activo) return flujo.getTracks().forEach((t) => t.stop());
      video.current.srcObject = flujo;
      await video.current.play().catch(() => {});

      let detectar;
      if ('BarcodeDetector' in window && (await window.BarcodeDetector.getSupportedFormats?.())?.includes('qr_code')) {
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        detectar = async () => (await detector.detect(video.current))[0]?.rawValue ?? null;
      } else {
        const { default: jsQR } = await import('jsqr');
        detectar = async () => {
          const v = video.current;
          if (!v.videoWidth) return null;
          const c = lienzo.current;
          const escala = Math.min(1, 640 / v.videoWidth);
          c.width = Math.round(v.videoWidth * escala);
          c.height = Math.round(v.videoHeight * escala);
          const ctx = c.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(v, 0, 0, c.width, c.height);
          const img = ctx.getImageData(0, 0, c.width, c.height);
          return jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })?.data ?? null;
        };
      }

      const ciclo = async () => {
        if (!activo) return;
        if (!pausadoRef.current) {
          try {
            const texto = await detectar();
            if (texto && activo && !pausadoRef.current) onLeer(texto);
          } catch {
            /* cuadro sin leer: se intenta con el siguiente */
          }
        }
        temporizador = setTimeout(ciclo, 250);
      };
      ciclo();
    }

    iniciar();
    return () => {
      activo = false;
      clearTimeout(temporizador);
      flujo?.getTracks().forEach((t) => t.stop());
    };
  }, [onLeer]);

  if (error) return <div className="alerta error">{error}</div>;
  return (
    <div className={`camara-escaner ${pausado ? 'pausada' : ''}`}>
      <video ref={video} muted playsInline />
      <div className="mira" />
      <canvas ref={lienzo} hidden />
    </div>
  );
}

/**
 * Paso de escaneo dentro de la verificación: se escanea el QR de cada rollo de las telas que
 * se reciben (tantos escaneos como rollos digitados). Muestra en qué referencia se va a guardar
 * y en cuál quedó cada lectura. El formulario no deja guardar hasta que todo esté escaneado.
 * @param telas [{ ordenDetalleId, referencia, nombre, fotoUrl, slug, esperados }] telas que se reciben
 */
export default function EscanerRollos({ telas, resumen, setResumen, registrar, quitar }) {
  const [activo, setActivo] = useState(null);
  const [camara, setCamara] = useState(false);
  const [mensaje, setMensaje] = useState(null); // { tipo: 'ok' | 'error', texto }
  const [elegir, setElegir] = useState(null); // { codigo, opciones }
  const [manual, setManual] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [, iniciarTransicion] = useTransition();
  const ultimaLectura = useRef({ texto: '', hora: 0 });
  const enviando = useRef(false);

  const conConteo = telas.map((t) => ({ ...t, escaneados: resumen.porLinea[t.ordenDetalleId] ?? 0 }));
  const pendientes = conConteo.filter((t) => t.escaneados < t.esperados);
  // Color donde se guarda el próximo rollo: el escogido, o el único que falta.
  const telaActiva =
    pendientes.find((t) => t.ordenDetalleId === activo) ?? (pendientes.length === 1 ? pendientes[0] : null);
  const totalEsperados = conConteo.reduce((s, t) => s + t.esperados, 0);
  const totalEscaneados = conConteo.reduce((s, t) => s + Math.min(t.escaneados, t.esperados), 0);

  // Datos que necesita el servidor en cada escaneo (en refs para que la cámara no se reinicie).
  const esperadosRef = useRef({});
  esperadosRef.current = Object.fromEntries(telas.map((t) => [t.ordenDetalleId, t.esperados]));
  const activoRef = useRef(null);
  activoRef.current = telaActiva?.ordenDetalleId ?? null;

  const enviar = useCallback(
    async (codigo, elegido = null) => {
      if (enviando.current) return;
      enviando.current = true;
      setOcupado(true);
      try {
        const r = await registrar(codigo, esperadosRef.current, elegido ?? activoRef.current);
        if (r.resumen) setResumen(r.resumen);
        if (r.ok) {
          setElegir(null);
          setMensaje({ tipo: 'ok', texto: `✓ Guardado en ${r.referencia} (${r.nombre}) — rollo ${r.rollo} de ${r.esperados}` });
          setActivo(r.rollo < r.esperados ? r.ordenDetalleId : null);
          avisar(true);
        } else if (r.elegir) {
          setElegir({ codigo: r.codigo, opciones: r.elegir });
          setMensaje(null);
          avisar(true);
        } else {
          setMensaje({ tipo: 'error', texto: r.error });
          avisar(false);
        }
      } catch {
        setMensaje({ tipo: 'error', texto: 'No se pudo guardar el escaneo. Revisa la conexión.' });
        avisar(false);
      } finally {
        enviando.current = false;
        setOcupado(false);
      }
    },
    [registrar, setResumen],
  );

  const onLeerCamara = useCallback(
    (texto) => {
      const ahora = Date.now();
      const previa = ultimaLectura.current;
      if (texto === previa.texto && ahora - previa.hora < PAUSA_TRAS_LEER) return;
      ultimaLectura.current = { texto, hora: ahora };
      enviar(texto);
    },
    [enviar],
  );

  // Tras cada lectura la cámara espera un momento para no contar dos veces el mismo rollo.
  const [enPausa, setEnPausa] = useState(false);
  useEffect(() => {
    if (!mensaje) return;
    setEnPausa(true);
    const t = setTimeout(() => setEnPausa(false), PAUSA_TRAS_LEER);
    return () => clearTimeout(t);
  }, [mensaje]);

  function enviarManual(e) {
    e.preventDefault();
    const texto = manual.trim();
    if (!texto) return;
    setManual('');
    enviar(texto);
  }

  function quitarEscaneo(id) {
    if (!window.confirm('¿Quitar este escaneo?')) return;
    iniciarTransicion(async () => {
      const r = await quitar(id);
      if (r.resumen) setResumen(r.resumen);
      setMensaje(r.ok ? { tipo: 'ok', texto: 'Escaneo quitado' } : { tipo: 'error', texto: r.error });
    });
  }

  if (!telas.length) {
    return (
      <div className="alerta aviso">
        Aquí aparecen las telas que se reciben cuando tengan sus rollos digitados y estén aceptadas. Las telas devueltas no se
        escanean.
      </div>
    );
  }

  const completo = totalEscaneados >= totalEsperados && conConteo.every((t) => t.escaneados === t.esperados);

  return (
    <div className="escaner-rollos">
      <div className="progreso-escaneo">
        <strong>
          Rollos escaneados: {totalEscaneados} de {totalEsperados}
        </strong>
        <div className="barra-progreso">
          <div style={{ width: `${totalEsperados ? (totalEscaneados / totalEsperados) * 100 : 0}%` }} />
        </div>
      </div>

      {pendientes.length > 0 ? (
        <>
          <div className={`guardando-en ${telaActiva ? '' : 'sin-color'}`}>
            {telaActiva ? (
              <>
                Se guardará en: <strong>{telaActiva.referencia}</strong> · {telaActiva.nombre}
                <span className="nota">
                  {' '}
                  (lleva {telaActiva.escaneados} de {telaActiva.esperados})
                </span>
              </>
            ) : (
              <>Escanea un rollo: la referencia se detecta sola (si hay varios colores de la misma tela, te pregunta cuál).</>
            )}
          </div>

          <div className="acciones-escaner">
            <button type="button" className={camara ? 'secundario' : ''} onClick={() => setCamara((c) => !c)}>
              {camara ? 'Cerrar cámara' : '📷 Escanear con la cámara'}
            </button>
            <div className="escaner-manual">
              <input
                value={manual}
                onChange={(e) => setManual(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && enviarManual(e)}
                placeholder="Pistola o código a mano"
                aria-label="Código del rollo"
                autoComplete="off"
              />
              <button type="button" className="secundario" disabled={ocupado} onClick={enviarManual}>Sumar</button>
            </div>
          </div>

          {camara && <Camara onLeer={onLeerCamara} pausado={enPausa || ocupado || !!elegir} />}
        </>
      ) : completo ? (
        <div className="alerta ok">✓ Todos los rollos están escaneados. Ya puedes guardar la verificación.</div>
      ) : null}

      {mensaje && <div className={`alerta ${mensaje.tipo === 'ok' ? 'ok' : 'error'} mensaje-escaneo`}>{mensaje.texto}</div>}

      {elegir && (
        <div className="elegir-color">
          <p>Este pedido tiene varios colores de {elegir.opciones[0].nombre}. ¿En cuál se guarda el rollo?</p>
          <div className="opciones-color">
            {elegir.opciones.map((o) => (
              <button key={o.ordenDetalleId} type="button" disabled={ocupado} onClick={() => enviar(elegir.codigo, o.ordenDetalleId)}>
                {o.referencia} ({o.escaneados} de {o.esperados})
              </button>
            ))}
            <button type="button" className="secundario" onClick={() => setElegir(null)}>Cancelar</button>
          </div>
        </div>
      )}

      <ul className="lista-escaneo">
        {conConteo.map((t) => {
          const lleno = t.escaneados === t.esperados;
          const sobran = t.escaneados > t.esperados;
          const esActiva = telaActiva?.ordenDetalleId === t.ordenDetalleId;
          return (
            <li key={t.ordenDetalleId} className={`${esActiva ? 'activa' : ''} ${lleno ? 'llena' : ''}`}>
              <span className="ref-con-foto">
                {t.fotoUrl ? <img src={t.fotoUrl} alt={t.referencia} /> : <span className="sin-foto-mini" />}
                <span>
                  <strong>{t.referencia}</strong> · {t.nombre}
                  <a href={`/telas/tipo/${t.slug}?color=${encodeURIComponent(t.referencia)}`} target="_blank" rel="noreferrer" className="nota" style={{ display: 'block' }}>
                    ¿Sin etiqueta? Imprimir QR
                  </a>
                </span>
              </span>
              <span className="conteo-escaneo">
                {t.escaneados} / {t.esperados}
              </span>
              {sobran ? (
                <span className="etiqueta DEVUELTA">Sobran {t.escaneados - t.esperados}</span>
              ) : lleno ? (
                <span className="etiqueta ACEPTADA">Completo</span>
              ) : esActiva ? (
                <span className="etiqueta activa-escaneo">Guardando aquí</span>
              ) : (
                <button type="button" className="pequeno secundario" onClick={() => setActivo(t.ordenDetalleId)}>
                  Guardar aquí
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {resumen.escaneos.length > 0 && (
        <details className="historial-escaneos">
          <summary>Ver cada escaneo ({resumen.escaneos.length})</summary>
          <ul>
            {resumen.escaneos.map((e) => (
              <li key={e.id}>
                <span>
                  {formatoFechaHora(e.fecha)} · {e.referencia} · {e.nombre} · {e.usuario}
                </span>
                <button type="button" className="pequeno secundario" onClick={() => quitarEscaneo(e.id)}>Quitar</button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
