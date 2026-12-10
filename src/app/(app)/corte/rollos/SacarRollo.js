'use client';

import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { formatoNumero } from '@/lib/formato';
import { Camara, avisar } from '@/app/(app)/telas/escanear/EscanerInventario';

const m = (v) => (v === null || v === undefined ? 'sin metros anotados' : `${formatoNumero(v)} m`);

// La pistola lectora "escribe" el código muy rápido (unos milisegundos por letra) y da Enter;
// una persona tarda mucho más. Así se distingue un escaneo de un código escrito a mano.
const PAUSA_MAXIMA_PISTOLA = 120; // ms entre dos letras
const PROMEDIO_MAXIMO_PISTOLA = 45; // ms por letra en promedio
const NO_A_MANO = 'Escanea el QR del rollo con la pistola o con la cámara. El código no se puede escribir a mano.';

/** ¿Las teclas (sus horas) llegaron a la velocidad de una pistola lectora? */
function fueEscaneado(horas, largo) {
  if (largo < 4 || horas.length < largo) return false; // menos teclas que letras: se pegó o autocompletó
  let mayor = 0;
  for (let i = 1; i < horas.length; i++) mayor = Math.max(mayor, horas[i] - horas[i - 1]);
  const promedio = (horas[horas.length - 1] - horas[0]) / (horas.length - 1);
  return mayor <= PAUSA_MAXIMA_PISTOLA && promedio <= PROMEDIO_MAXIMO_PISTOLA;
}

/**
 * Sacar un rollo de bodega: se escoge la orden de corte y se escanea el QR del rollo, con la
 * cámara del celular o con la pistola lectora en el computador. No se puede escribir el código
 * a mano: así cada rollo que sale queda con su QR. Luego se confirma y el rollo queda por cerrar.
 */
export default function SacarRollo({ ordenes, ordenInicial, consultar, sacar }) {
  const [ordenId, setOrdenId] = useState(ordenInicial ? String(ordenInicial) : '');
  const [codigo, setCodigo] = useState('');
  const [consulta, setConsulta] = useState(null); // { rollo, error, avisos }
  const [mensaje, setMensaje] = useState(null); // { bien, texto }
  const [camara, setCamara] = useState(false);
  const [conPistola, setConPistola] = useState(false);
  const [ocupado, iniciar] = useTransition();
  const campo = useRef(null);
  const leido = useRef(''); // último QR escaneado (lo que se manda al sacar el rollo)
  const teclas = useRef([]); // hora de cada letra que llegó al campo de la pistola

  // La pistola se usa en el computador; en el celular solo la cámara (así no se abre el teclado).
  useEffect(() => {
    const computador = window.matchMedia('(pointer: fine)').matches;
    setConPistola(computador);
  }, []);

  const buscar = useCallback(
    (texto, orden, silencioso = false) => {
      const t = String(texto ?? '').trim();
      if (!t) return;
      leido.current = t;
      setMensaje(null);
      iniciar(async () => {
        const res = await consultar(t, orden || null);
        setConsulta(res);
        if (!silencioso) avisar(!res.error);
      });
    },
    [consultar],
  );

  // Si cambia la orden (o la página se actualiza) con un rollo en pantalla, se vuelve a revisar sin sonar.
  useEffect(() => {
    if (leido.current) buscar(leido.current, ordenId, true);
  }, [ordenId, buscar]);

  const onLeerCamara = useCallback(
    (texto) => {
      setCamara(false);
      buscar(texto, ordenId);
    },
    [buscar, ordenId],
  );

  const leerPistola = (e) => {
    e.preventDefault();
    const texto = codigo.trim();
    const escaneado = fueEscaneado(teclas.current, texto.length);
    teclas.current = [];
    setCodigo('');
    if (!texto) return;
    if (!escaneado) {
      leido.current = '';
      setConsulta(null);
      setMensaje({ bien: false, texto: NO_A_MANO });
      avisar(false);
      return;
    }
    buscar(texto, ordenId);
  };

  const confirmar = () => {
    const r = consulta?.rollo;
    if (!r || consulta.error || !leido.current) return;
    iniciar(async () => {
      const res = await sacar({ codigo: leido.current, ordenCorteId: ordenId });
      if (res.ok) {
        const orden = ordenes.find((o) => String(o.id) === ordenId);
        setMensaje({ bien: true, texto: `El rollo ${res.codigo} salió de bodega para la orden ${orden?.codigo ?? ''}. Queda por cerrar.` });
        setConsulta(null);
        leido.current = '';
        campo.current?.focus();
      } else {
        setMensaje({ bien: false, texto: res.error });
      }
    });
  };

  const r = consulta?.rollo;
  const puedeSacar = r && !consulta.error && ordenId && !ocupado;

  return (
    <section className="panel form-lateral sacar-rollo" aria-labelledby="titulo-sacar">
      <h2 id="titulo-sacar">Sacar rollo de bodega</h2>
      <p className="intro">Escoge la orden y escanea el QR del rollo. El código no se puede escribir a mano.</p>

      <div className="campo">
        <label htmlFor="s-orden">Orden de corte</label>
        <select id="s-orden" value={ordenId} onChange={(e) => setOrdenId(e.target.value)}>
          <option value="">Escoge la orden…</option>
          {ordenes.map((o) => (
            <option key={o.id} value={o.id}>
              {o.codigo} · {o.fecha}{o.descripcion ? ` · ${o.descripcion}` : ''}
            </option>
          ))}
        </select>
        {ordenes.length === 0 && <div className="nota">Aún no hay órdenes de corte. Crea una primero.</div>}
      </div>

      {conPistola && (
        <form className="campo" onSubmit={leerPistola}>
          <label htmlFor="s-pistola">Pistola lectora</label>
          <input
            id="s-pistola"
            ref={campo}
            value={codigo}
            onChange={(e) => {
              setCodigo(e.target.value);
              if (!e.target.value) teclas.current = [];
            }}
            onKeyDown={(e) => {
              if (e.key.length === 1) teclas.current.push(e.timeStamp);
            }}
            onPaste={(e) => e.preventDefault()}
            onDrop={(e) => e.preventDefault()}
            placeholder="Haz clic aquí y escanea el QR…"
            autoComplete="off"
            spellCheck={false}
            aria-describedby="s-pistola-nota"
          />
          <div id="s-pistola-nota" className="nota">Con el cursor en este campo, dispara la pistola al QR del rollo.</div>
        </form>
      )}

      <button type="button" className={`boton-camara ${camara ? 'secundario' : ''}`} onClick={() => setCamara((c) => !c)}>
        {camara ? 'Cerrar cámara' : 'Escanear con la cámara'}
      </button>
      {camara && <Camara onLeer={onLeerCamara} pausado={ocupado} />}

      <div aria-live="polite">
        {mensaje && <div className={`alerta ${mensaje.bien ? 'ok' : 'error'}`}>{mensaje.texto}</div>}

        {consulta && (
          <div className={`ficha-salida ${consulta.error ? 'con-error' : ''}`}>
            {r && (
              <>
                <div className="salida-cabeza">
                  <span className="codigo-rollo">{r.codigo}</span>
                  {!consulta.error && <span className="chip-rol rol-USUARIO">En bodega</span>}
                </div>
                <p className="salida-tela">
                  <strong>{r.tela}</strong>
                  {r.color && ` · ${r.color}`}
                  <span className="sub">{r.pedido ? `Pedido ${r.pedido} · rollo ${r.numero} de ${r.total}` : 'Sin orden de compra'}</span>
                </p>
                {!consulta.error && (
                  <p className="saldo-rollo">
                    Tiene <strong>{m(r.saldo)}</strong>
                    {r.yaSalio && r.metraje !== null && r.saldo !== r.metraje && <span className="sub">Llegó con {m(r.metraje)}</span>}
                  </p>
                )}
              </>
            )}
            {consulta.error && <div className="alerta error">{consulta.error}</div>}
            {consulta.avisos?.map((a) => (
              <div key={a} className="alerta aviso">{a}</div>
            ))}
            {r && !consulta.error && (
              <button type="button" className="grande" disabled={!puedeSacar} onClick={confirmar}>
                {ocupado ? 'Guardando…' : ordenId ? 'Sacar de bodega' : 'Escoge la orden para sacarlo'}
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
