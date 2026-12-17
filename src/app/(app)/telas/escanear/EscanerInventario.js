'use client';

import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import {
  formatoFechaHora,
  formatoNumero,
  formatoMoneda,
  ESTADOS_ORDEN,
  RESULTADOS_RECEPCION,
  resultadoTela,
  MOTIVOS_DEVOLUCION,
} from '@/lib/formato';

const PAUSA_TRAS_LEER = 800; // ms: la cámara descansa un momento después de cada lectura
const MISMO_CODIGO = 5000; // ms: el mismo código leído otra vez en este tiempo no se cuenta
const CADA_CUADRO = 100; // ms entre intentos de lectura de la cámara (unas 10 por segundo)
const DURACION_AVISO = 5000; // ms: tiempo que se ve el aviso de cada escaneo

// Un solo AudioContext para todos los pitidos: crear uno por escaneo es lento y el celular
// deja de sonar después de varios.
let audio = null;

/** Pitido corto y vibración para confirmar el escaneo en el celular. */
export function avisar(bien) {
  try {
    navigator.vibrate?.(bien ? 80 : [60, 60, 60]);
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
    const osc = audio.createOscillator();
    osc.frequency.value = bien ? 880 : 220;
    osc.connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + (bien ? 0.09 : 0.25));
  } catch {
    /* sin sonido: no pasa nada */
  }
}

/**
 * Lector con la cámara: usa el lector del navegador (BarcodeDetector) si existe;
 * si no, la librería jsQR. Llama a onLeer(texto) con cada código encontrado.
 */
export function Camara({ onLeer, pausado }) {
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

      // Solo se lee el centro de la imagen (donde está la mira): es más rápido y no se confunde
      // con otros stickers que salgan en los bordes.
      const recortar = () => {
        const v = video.current;
        if (!v.videoWidth) return null;
        const lado = Math.round(Math.min(v.videoWidth, v.videoHeight) * 0.8);
        const c = lienzo.current;
        const salida = Math.min(lado, 640);
        c.width = salida;
        c.height = salida;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(v, (v.videoWidth - lado) / 2, (v.videoHeight - lado) / 2, lado, lado, 0, 0, salida, salida);
        return { c, ctx };
      };
      let detectar;
      if ('BarcodeDetector' in window && (await window.BarcodeDetector.getSupportedFormats?.())?.includes('qr_code')) {
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        detectar = async () => {
          const r = recortar();
          if (!r) return null;
          return (await detector.detect(r.c))[0]?.rawValue ?? null;
        };
      } else {
        const { default: jsQR } = await import('jsqr');
        detectar = async () => {
          const r = recortar();
          if (!r) return null;
          const img = r.ctx.getImageData(0, 0, r.c.width, r.c.height);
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
        temporizador = setTimeout(ciclo, CADA_CUADRO);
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
function FichaEscaneo({ info, puedeVerPedidos, verPrecio = true }) {
  const { tela, pedido, llegada, rollo } = info;
  return (
    <div className="tarjeta ficha-escaneo">
      {rollo && (
        <div className="ficha-rollo">
          <div>
            <div className="nota">Rollo {rollo.codigo}</div>
            <strong>
              {rollo.numero ? `${rollo.numero} de ${rollo.total}` : 'QR solicitado sin OC'}
              {rollo.metraje !== null && ` · ${formatoNumero(rollo.metraje)} m`}
            </strong>
            {rollo.estado && !rollo.devuelto && (
              <div style={{ marginTop: '.2rem' }}>
                <span className={`etiqueta ${{ bodega: 'RECIBIDA', corte: 'PENDIENTE', agotado: 'ANULADA' }[rollo.estado]}`}>
                  {{ bodega: 'En bodega', corte: 'En corte', agotado: 'Agotado' }[rollo.estado]}
                </span>
                {rollo.saldo !== null && rollo.estado !== 'agotado' && <> · le quedan {formatoNumero(rollo.saldo)} m</>}
                {rollo.ops?.length > 0 && (
                  <span className="nota"> · {rollo.estado === 'corte' ? 'en la OP' : 'se usó en OP'} {rollo.ops.join(', ')}</span>
                )}
              </div>
            )}
            {rollo.devueltos > 0 && (
              <div className="nota">
                Recibida parcialmente: {rollo.total - rollo.devueltos} de {rollo.total} rollos ({rollo.devueltos} devuelto
                {rollo.devueltos === 1 ? '' : 's'})
              </div>
            )}
          </div>
          <div className="nota" style={{ textAlign: 'right' }}>
            {rollo.registradoEn ? (
              <>
                Registrado el {formatoFechaHora(rollo.registradoEn)}
                {rollo.registradoPor && <> · {rollo.registradoPor}</>}
              </>
            ) : (
              'Sin registrar'
            )}
          </div>
        </div>
      )}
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
            {verPrecio && <div><dt>Precio por metro</dt><dd>{formatoMoneda(pedido.precioUnitario)}</dd></div>}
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
                    <span className={`etiqueta ${resultadoTela(llegada.resultado, llegada.parcial)}`}>
                      {RESULTADOS_RECEPCION[resultadoTela(llegada.resultado, llegada.parcial)]}
                    </span>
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
      ) : info.sinOc ? (
        <>
          <h3>Sin orden de compra</h3>
          <p style={{ marginTop: 0 }}>
            QR solicitado sin OC el {formatoFechaHora(info.sinOc.solicitadoEn)} por {info.sinOc.solicitadoPor}.
            {info.sinOc.observacion && <span className="nota"> Motivo: {info.sinOc.observacion}</span>}
          </p>
        </>
      ) : (
        <p className="nota">
          {info.sinLlegada
            ? 'Esta tela aún no tiene pedidos.'
            : 'Este QR es de la tela, no de un pedido: no tiene información de pedido.'}
        </p>
      )}

      <p className="nota" style={{ marginBottom: 0 }}>
        Rollos registrados {pedido && !info.pedidoEsUltimo ? 'de esta tela en este pedido' : 'de esta tela'}: {info.escaneos}
        {pedido && !info.pedidoEsUltimo && llegada ? ` de ${llegada.rollos}` : ''}.
      </p>
    </div>
  );
}

/**
 * Escáner (prueba): con la cámara del celular ("Escanear rollo") o con una pistola lectora
 * (escribe el código en el campo y da Enter). Cada escaneo se guarda en la base de datos y
 * se muestra la información de la tela y del pedido.
 */
export default function EscanerInventario({ recientesIniciales, registrar, quitar, puedeVerPedidos, soloConsulta = false }) {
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

  // Fila de escaneos: si la pistola lee varios rollos seguidos, ninguno se pierde; se guardan en orden.
  const pendientes = useRef([]);
  const enviarUno = useCallback(
    async (texto) => {
      try {
        const r = await registrar(texto);
        if (r.recientes) setRecientes(r.recientes);
        if (r.ok) {
          setInfo(r.info);
          const t = r.info.tela;
          const tela = `${t.referencia}${t.color ? ` · ${t.color}` : ''}`;
          const ro = r.info.rollo;
          if (r.registrado === true) {
            setMensaje({
              tipo: 'ok',
              texto: r.info.pedido
                ? `✓ Rollo ${ro.codigo} registrado: ${tela} — rollo ${ro.numero} de ${ro.total} (${formatoNumero(ro.metraje)} m), pedido ${r.info.pedido.numero}`
                : `✓ Rollo ${ro.codigo} registrado: ${tela} — QR solicitado sin OC`,
            });
          } else if (soloConsulta && ro) {
            setMensaje({ tipo: 'aviso', texto: `Rollo ${ro.codigo}: ${tela}${ro.metraje != null ? ` (llegó con ${formatoNumero(ro.metraje)} m)` : ''}.` });
          } else if (r.registrado === false) {
            setMensaje({ tipo: 'aviso', texto: `El rollo ${ro.codigo} ya estaba registrado: solo se muestra su información (${tela}).` });
          } else {
            setMensaje({ tipo: 'aviso', texto: `Información de ${tela} (este QR no registra rollos).` });
          }
          avisar(true);
        } else {
          setMensaje({ tipo: 'error', texto: r.error });
          avisar(false);
        }
      } catch {
        setMensaje({ tipo: 'error', texto: 'No se pudo guardar el escaneo. Revisa la conexión.' });
        avisar(false);
      }
    },
    [registrar],
  );
  const enviar = useCallback(
    async (texto) => {
      pendientes.current.push(texto);
      if (enviando.current) return;
      enviando.current = true;
      setOcupado(true);
      try {
        while (pendientes.current.length) await enviarUno(pendientes.current.shift());
      } finally {
        enviando.current = false;
        setOcupado(false);
        // La pistola sigue escribiendo en el campo sin tener que tocarlo.
        if (esComputador.current) campoPistola.current?.focus();
      }
    },
    [enviarUno],
  );

  const onLeerCamara = useCallback(
    (texto) => {
      const ahora = Date.now();
      const previa = ultimaLectura.current;
      if (texto === previa.texto && ahora - previa.hora < MISMO_CODIGO) return;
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
    // Los errores se quedan a la vista hasta el siguiente escaneo, para que se alcancen a leer.
    const borrar = mensaje.tipo === 'error' ? null : setTimeout(() => setMensaje(null), DURACION_AVISO);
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
    if (!window.confirm('¿Quitar este registro? El rollo quedará sin registrar y se podrá volver a escanear.')) return;
    iniciarTransicion(async () => {
      const r = await quitar(id);
      if (r.recientes) setRecientes(r.recientes);
      setMensaje(r.ok ? { tipo: 'ok', texto: 'Registro quitado' } : { tipo: 'error', texto: r.error });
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
            {/* Nunca se desactiva: con el botón desactivado el Enter de la pistola no envía y se perdería el código. */}
            <button type="submit" className="secundario">{soloConsulta ? 'Consultar' : 'Guardar'}</button>
          </div>
        </form>

        {mensaje && <div className={`alerta ${mensaje.tipo} mensaje-escaneo`}>{mensaje.texto}</div>}
      </div>

      {info && <FichaEscaneo info={info} puedeVerPedidos={puedeVerPedidos} verPrecio={!soloConsulta} />}

      {recientes.length > 0 && (
        <details className="tarjeta historial-escaneos">
          <summary>Últimos rollos registrados ({recientes.length})</summary>
          <ul className="lista-ingresos">
            {recientes.map((e) => (
              <li key={e.id}>
                <span>
                  <strong>{e.referencia}</strong>
                  {e.rollo && ` · ${e.rollo.codigo}`}
                  {e.rollo?.metraje != null && ` (${formatoNumero(e.rollo.metraje)} m)`}
                  {e.numero ? ` · pedido ${e.numero}` : ' · QR solicitado sin OC'}
                  <span className="nota" style={{ display: 'block' }}>
                    {formatoFechaHora(e.fecha)} · {e.usuario}
                  </span>
                </span>
                {quitar && <button type="button" className="pequeno secundario" onClick={() => quitarEscaneo(e.id)}>Quitar</button>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
