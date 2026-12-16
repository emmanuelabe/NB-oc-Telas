'use client';

import { useCallback, useRef, useState, useTransition } from 'react';
import { formatoNumero, formatoFechaHora } from '@/lib/formato';
import { rolloExtendidoAction } from '@/modules/ordenes-trabajo/actions';
import { Camara, avisar } from '@/app/(app)/telas/escanear/EscanerInventario';

const metros = (m) => (m === null || m === undefined ? 'sin metros' : `${formatoNumero(m)} m`);

/**
 * Rollos que se extienden en esta orden: se escanea el QR de cada rollo (pistola, cámara o escrito)
 * y desde ahí queda en corte para esta orden, así nadie más lo toma. Cuánto se usó de cada uno se
 * anota al cerrar, en la hoja de corte (eso lo descuenta del inventario).
 * rollos: salidas de la orden de trabajo (salidasDeTrabajo).
 */
export default function RollosExtendido({ ordenId, rollos = [], puedeEscanear }) {
  const [codigo, setCodigo] = useState('');
  const [mensaje, setMensaje] = useState(null); // { tipo: 'ok' | 'error', texto }
  const [camara, setCamara] = useState(false);
  const [pausa, setPausa] = useState(false);
  const [enviando, iniciar] = useTransition();
  // Rollo de una tela que no está en la ficha: espera la autorización del administrador de cortes.
  const [fuera, setFuera] = useState(null); // { texto, codigo, tela, color, telasOrden, error }
  const [auto, setAuto] = useState({ nombre: '', cedula: '', motivo: '' });

  const agregar = (texto) => {
    const t = String(texto ?? '').trim();
    if (!t) return;
    iniciar(async () => {
      const r = await rolloExtendidoAction(ordenId, 'agregar', { codigo: t });
      avisar(Boolean(r?.ok));
      if (r?.fueraDeOrden) {
        setFuera({ texto: t, codigo: r.codigo, tela: r.tela, color: r.color, telasOrden: r.telasOrden ?? [], error: null });
        setAuto({ nombre: '', cedula: '', motivo: '' });
        setMensaje(null);
      } else {
        setFuera(null);
        setMensaje(r?.ok ? { tipo: 'ok', texto: `${r.codigo} anotado: queda en corte para esta orden` } : { tipo: 'error', texto: r?.error ?? 'No se pudo anotar' });
      }
      // Siempre queda limpio: si no, el siguiente código de la pistola se pegaría al incorrecto.
      setCodigo('');
    });
  };
  const autorizar = () => {
    if (!fuera) return;
    iniciar(async () => {
      const r = await rolloExtendidoAction(ordenId, 'agregar', { codigo: fuera.texto, autorizacion: auto });
      if (r?.ok) {
        avisar(true);
        setFuera(null);
        setMensaje({ tipo: 'ok', texto: `${r.codigo} anotado con la autorización de ${auto.nombre.trim()}` });
      } else if (r?.errorAutorizacion) {
        setFuera((f) => ({ ...f, error: r.errorAutorizacion }));
      } else {
        avisar(false);
        setFuera(null);
        setMensaje({ tipo: 'error', texto: r?.error ?? 'No se pudo anotar' });
      }
    });
  };
  const agregarRef = useRef(agregar);
  agregarRef.current = agregar;
  const ultima = useRef({ texto: '', hora: 0 });
  const onLeerCamara = useCallback((texto) => {
    const ahora = Date.now();
    if (texto === ultima.current.texto && ahora - ultima.current.hora < 5000) return;
    ultima.current = { texto, hora: ahora };
    agregarRef.current(texto);
    setPausa(true);
    setTimeout(() => setPausa(false), 1500);
  }, []);
  const quitar = (r) => {
    if (!window.confirm(`¿Quitar ${r.rollo.codigo} de esta orden? Vuelve a bodega como estaba.`)) return;
    iniciar(async () => {
      const x = await rolloExtendidoAction(ordenId, 'quitar', { salidaId: r.id });
      setMensaje(x?.ok ? { tipo: 'ok', texto: `${r.rollo.codigo} volvió a bodega` } : { tipo: 'error', texto: x?.error ?? 'No se pudo quitar' });
    });
  };

  const total = Math.round(rollos.reduce((s, r) => s + (r.metrosAntes ?? 0), 0) * 100) / 100;

  return (
    <div className="rollos-extendido">
      <div className="etiqueta-campo">
        Rollos que se extienden {rollos.length > 0 && <span className="nota">({rollos.length} · {formatoNumero(total)} m)</span>}
      </div>
      {puedeEscanear && (
        <div className="escanear-extendido">
          <input
            aria-label="Código del rollo"
            value={codigo}
            maxLength={40}
            autoComplete="off"
            placeholder="Escanea el QR del rollo o escribe su ID (R-00012)"
            onChange={(e) => {
              setCodigo(e.target.value);
              setMensaje(null);
            }}
            onKeyDown={(e) => {
              // La pistola manda Enter al final del código.
              if (e.key === 'Enter') {
                e.preventDefault();
                agregar(e.currentTarget.value);
              }
            }}
          />
          <button type="button" className="pequeno" disabled={enviando || !codigo.trim()} onClick={() => agregar(codigo)}>
            {enviando ? 'Un momento…' : 'Agregar rollo'}
          </button>
          <button type="button" className="secundario pequeno" onClick={() => setCamara((c) => !c)}>
            {camara ? 'Cerrar cámara' : '📷 Cámara'}
          </button>
        </div>
      )}
      {camara && puedeEscanear && <Camara onLeer={onLeerCamara} pausado={pausa || Boolean(fuera)} />}
      {fuera && puedeEscanear && (
        <div className="tela-fuera" role="alert">
          <p className="tela-fuera-titulo">⛔ {fuera.codigo} no es una tela de esta orden</p>
          <p className="nota" style={{ margin: 0 }}>
            El rollo es <strong>{fuera.tela}{fuera.color ? ` · ${fuera.color}` : ''}</strong>. La ficha pide:{' '}
            <strong>{fuera.telasOrden.map((t) => `${t.tela}${t.color ? ` · ${t.color}` : ''}`).join(', ')}</strong>.
            La orden se debe seguir al pie de la letra: solo el administrador de cortes puede autorizar este rollo.
          </p>
          <div className="tela-fuera-campos">
            <div className="campo">
              <label htmlFor="aut-nombre">Nombre del administrador</label>
              <input id="aut-nombre" value={auto.nombre} maxLength={120} autoComplete="off" onChange={(e) => setAuto((a) => ({ ...a, nombre: e.target.value }))} />
            </div>
            <div className="campo">
              <label htmlFor="aut-cedula">Cédula</label>
              <input id="aut-cedula" value={auto.cedula} maxLength={15} inputMode="numeric" autoComplete="off" onChange={(e) => setAuto((a) => ({ ...a, cedula: e.target.value }))} />
            </div>
            <div className="campo">
              <label htmlFor="aut-motivo">Motivo (opcional)</label>
              <input id="aut-motivo" value={auto.motivo} maxLength={300} autoComplete="off" onChange={(e) => setAuto((a) => ({ ...a, motivo: e.target.value }))} />
            </div>
          </div>
          {fuera.error && <p className="texto-error nota" style={{ margin: 0 }}>{fuera.error}</p>}
          <div className="botones-fila">
            <button type="button" className="pequeno" disabled={enviando} onClick={autorizar}>{enviando ? 'Un momento…' : 'Autorizar y anotar'}</button>
            <button type="button" className="secundario pequeno" disabled={enviando} onClick={() => setFuera(null)}>No usar este rollo</button>
          </div>
        </div>
      )}
      {mensaje && <p className={mensaje.tipo === 'ok' ? 'nota' : 'texto-error nota'} role="status">{mensaje.tipo === 'ok' ? '✓ ' : ''}{mensaje.texto}</p>}
      {rollos.length > 0 ? (
        <div className="tabla-hoja">
          <table>
            <thead>
              <tr>
                <th>Rollo</th>
                <th>Tela</th>
                <th className="num">Tenía</th>
                <th>Escaneado</th>
                <th>Estado</th>
                {puedeEscanear && <th></th>}
              </tr>
            </thead>
            <tbody>
              {rollos.map((r) => (
                <tr key={r.id}>
                  <td><strong>{r.rollo.codigo}</strong></td>
                  <td>
                    {r.rollo.tela}{r.rollo.color ? ` · ${r.rollo.color}` : ''}
                    {r.autorizacion && (
                      <span className="nota tela-autorizada">
                        <br />⚠ Fuera de la orden · autorizó {r.autorizacion.nombre} (C.C. {r.autorizacion.cedula}){r.autorizacion.motivo ? ` · ${r.autorizacion.motivo}` : ''}
                      </span>
                    )}
                  </td>
                  <td className="num">{metros(r.metrosAntes)}</td>
                  <td>{formatoFechaHora(r.sacadoEn)}</td>
                  <td>
                    {r.cerradoEn
                      ? r.gastoTodo
                        ? 'Se gastó todo'
                        : `Usó ${metros(r.metrosUsados)} · quedan ${metros(r.metrosQuedan)}`
                      : r.enHoja
                        ? 'En la hoja, falta anotar lo usado'
                        : 'En corte (se anota al cerrar)'}
                  </td>
                  {puedeEscanear && (
                    <td>
                      {!r.enHoja && !r.cerradoEn && (
                        <button type="button" className="secundario pequeno" disabled={enviando} onClick={() => quitar(r)}>Quitar</button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="nota" style={{ margin: '.2rem 0 0' }}>
          {puedeEscanear ? 'Escaneen cada rollo antes de extenderlo: queda apartado para esta orden.' : 'Aún no se ha escaneado ningún rollo.'}
        </p>
      )}
    </div>
  );
}
