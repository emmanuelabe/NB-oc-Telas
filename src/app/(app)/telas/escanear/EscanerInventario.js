'use client';

import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import {
  formatoFechaHora,
  formatoNumero,
  formatoMoneda,
  ESTADOS_ORDEN,
  RESULTADOS_RECEPCION,
  MOTIVOS_DEVOLUCION,
} from '@/lib/formato';

const PAUSA_TRAS_LEER = 2000; // ms: evita contar dos veces el mismo rollo con la cámara
const DURACION_AVISO = 5000; // ms: tiempo que se ve el aviso de cada escaneo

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

/** Ficha con la información de la tela (y del pedido, si el QR es de un pedido). */
function FichaEscaneo({ info, puedeVerPedidos }) {
  const { tela, pedido, llegada } = info;
  return (
    <div className="tarjeta ficha-escaneo">
      <div className="ficha-tela">
        {tela.fotoUrl ? <img src={tela.fotoUrl} alt={tela.referencia} /> : <div className="sin-foto">Sin foto</div>}
        <div>
          <div className="nota">Tela</div>
          <h2 style={{ margin: '0 0 .2rem' }}>
            {tela.referencia}
            {tela.color && <span className="color-ficha"> · {tela.color}</span>}
          </h2>
          <div className="nota">{tela.nombre}</div>
          {(tela.composicion || tela.ancho) && (
            <div style={{ marginTop: '.3rem' }}>
              {tela.composicion && <div>Composición: {tela.composicion}</div>}
              {tela.ancho && <div>Ancho: {formatoNumero(tela.ancho)} m</div>}
            </div>
          )}
        </div>
      </div>

      {pedido ? (
        <>
          <h3>{info.pedidoEsUltimo ? 'Último pedido de esta tela' : 'Pedido'}</h3>
          <dl className="datos-ficha">
            <div>
              <dt>N° OC</dt>
              <dd>{puedeVerPedidos ? <Link href={`/ordenes/${pedido.id}`}>{pedido.numero}</Link> : pedido.numero}</dd>
            </div>
            <div>
              <dt>Estado</dt>
              <dd><span className={`etiqueta ${pedido.estado}`}>{ESTADOS_ORDEN[pedido.estado]}</span></dd>
            </div>
            <div><dt>Proveedor</dt><dd>{pedido.proveedor}</dd></div>
            <div><dt>Fecha de compra</dt><dd>{pedido.fechaCompra}</dd></div>
            <div><dt>Fecha de entrada</dt><dd>{pedido.fechaEntrada ?? '—'}</dd></div>
            <div><dt>Metraje pedido</dt><dd>{formatoNumero(pedido.metrajePedido)} m</dd></div>
            <div><dt>Precio por metro</dt><dd>{formatoMoneda(pedido.precioUnitario)}</dd></div>
          </dl>

          <h3>Llegada</h3>
          {llegada ? (
            <dl className="datos-ficha">
              <div><dt>Llegó</dt><dd>{llegada.fecha}</dd></div>
              <div><dt>Verificó</dt><dd>{llegada.verificador ?? '—'}</dd></div>
              <div>
                <dt>Resultado</dt>
                <dd>
                  {llegada.resultado ? (
                    <span className={`etiqueta ${llegada.resultado}`}>{RESULTADOS_RECEPCION[llegada.resultado]}</span>
                  ) : (
                    '—'
                  )}
                  {llegada.motivo && <span className="nota"> · {MOTIVOS_DEVOLUCION[llegada.motivo] ?? llegada.motivo}</span>}
                </dd>
              </div>
              <div>
                <dt>Recibido</dt>
                <dd>
                  {llegada.rollos} rollo{llegada.rollos === 1 ? '' : 's'} · {formatoNumero(llegada.metros)} m
                </dd>
              </div>
            </dl>
          ) : (
            <p className="nota" style={{ marginTop: 0 }}>Este pedido aún no ha llegado (no se ha verificado).</p>
          )}
        </>
      ) : (
        <p className="nota">
          {info.sinLlegada
            ? 'Esta tela aún no tiene pedidos.'
            : 'Este QR es de la tela, no de un pedido: no tiene información de pedido.'}
        </p>
      )}

      <p className="nota" style={{ marginBottom: 0 }}>
        Escaneado {info.escaneos} {info.escaneos === 1 ? 'vez' : 'veces'}
        {pedido && !info.pedidoEsUltimo ? ' en este pedido' : ''}.
      </p>
    </div>
  );
}

/**
 * Escáner (prueba): con la cámara del celular ("Escanear rollo") o con una pistola lectora
 * (escribe el código en el campo y da Enter). Cada escaneo se guarda en la base de datos y
 * se muestra la información de la tela y del pedido.
 */
export default function EscanerInventario({ recientesIniciales, registrar, quitar, puedeVerPedidos }) {
  const [recientes, setRecientes] = useState(recientesIniciales);
  const [camara, setCamara] = useState(false);
  const [mensaje, setMensaje] = useState(null); // { tipo: 'ok' | 'error', texto }
  const [info, setInfo] = useState(null); // ficha del último escaneo
  const [codigo, setCodigo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [, iniciarTransicion] = useTransition();
  const ultimaLectura = useRef({ texto: '', hora: 0 });
  const enviando = useRef(false);
  const campoPistola = useRef(null);
  // En el computador el campo de la pistola queda listo; en el celular no (abriría el teclado).
  const esComputador = useRef(false);
  useEffect(() => {
    esComputador.current = window.matchMedia('(pointer: fine)').matches;
    if (esComputador.current) campoPistola.current?.focus();
  }, []);

  const enviar = useCallback(
    async (texto) => {
      if (enviando.current) return;
      enviando.current = true;
      setOcupado(true);
      try {
        const r = await registrar(texto);
        if (r.recientes) setRecientes(r.recientes);
        if (r.ok) {
          setInfo(r.info);
          const t = r.info.tela;
          setMensaje({
            tipo: 'ok',
            texto: `✓ Guardado: ${t.referencia}${t.color ? ` · ${t.color}` : ''}${r.info.pedido ? ` — pedido ${r.info.pedido.numero}` : ''}`,
          });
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
        // La pistola sigue escribiendo en el campo sin tener que tocarlo.
        if (esComputador.current) campoPistola.current?.focus();
      }
    },
    [registrar],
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

  // Tras cada lectura la cámara espera un momento para no contar dos veces el mismo rollo,
  // y el aviso se borra solo después de unos segundos.
  const [enPausa, setEnPausa] = useState(false);
  useEffect(() => {
    if (!mensaje) return;
    setEnPausa(true);
    const t = setTimeout(() => setEnPausa(false), PAUSA_TRAS_LEER);
    const borrar = setTimeout(() => setMensaje(null), DURACION_AVISO);
    return () => {
      clearTimeout(t);
      clearTimeout(borrar);
    };
  }, [mensaje]);

  function enviarPistola(e) {
    e.preventDefault();
    const texto = codigo.trim();
    if (!texto) return;
    setCodigo('');
    enviar(texto);
  }

  function quitarEscaneo(id) {
    if (!window.confirm('¿Quitar este escaneo?')) return;
    iniciarTransicion(async () => {
      const r = await quitar(id);
      if (r.recientes) setRecientes(r.recientes);
      setMensaje(r.ok ? { tipo: 'ok', texto: 'Escaneo quitado' } : { tipo: 'error', texto: r.error });
    });
  }

  return (
    <>
      <div className="tarjeta escaner-rollos escaner-simple">
        <button type="button" className={`grande boton-escanear ${camara ? 'secundario' : ''}`} onClick={() => setCamara((c) => !c)}>
          {camara ? 'Cerrar cámara' : '📷 Escanear con la cámara'}
        </button>

        {camara && <Camara onLeer={onLeerCamara} pausado={enPausa || ocupado} />}

        <form onSubmit={enviarPistola} className="escaner-pistola">
          <label htmlFor="codigo-pistola" className="nota">O con la pistola lectora (escanea aquí):</label>
          <div className="escaner-manual">
            <input
              id="codigo-pistola"
              ref={campoPistola}
              value={codigo}
              onChange={(e) => setCodigo(e.target.value)}
              placeholder="Escanea con la pistola…"
              autoComplete="off"
            />
            <button type="submit" className="secundario" disabled={ocupado}>Guardar</button>
          </div>
        </form>

        {mensaje && <div className={`alerta ${mensaje.tipo === 'ok' ? 'ok' : 'error'} mensaje-escaneo`}>{mensaje.texto}</div>}
      </div>

      {info && <FichaEscaneo info={info} puedeVerPedidos={puedeVerPedidos} />}

      {recientes.length > 0 && (
        <details className="tarjeta historial-escaneos">
          <summary>Últimos escaneos ({recientes.length})</summary>
          <ul className="lista-ingresos">
            {recientes.map((e) => (
              <li key={e.id}>
                <span>
                  <strong>{e.referencia}</strong>
                  {e.numero && ` · pedido ${e.numero}`}
                  <span className="nota" style={{ display: 'block' }}>
                    {formatoFechaHora(e.fecha)} · {e.usuario}
                  </span>
                </span>
                <button type="button" className="pequeno secundario" onClick={() => quitarEscaneo(e.id)}>Quitar</button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
