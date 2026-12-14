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

  const agregar = (texto) => {
    const t = String(texto ?? '').trim();
    if (!t) return;
    iniciar(async () => {
      const r = await rolloExtendidoAction(ordenId, 'agregar', { codigo: t });
      avisar(Boolean(r?.ok));
      setMensaje(r?.ok ? { tipo: 'ok', texto: `${r.codigo} anotado: queda en corte para esta orden` } : { tipo: 'error', texto: r?.error ?? 'No se pudo anotar' });
      // Siempre queda limpio: si no, el siguiente código de la pistola se pegaría al incorrecto.
      setCodigo('');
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
      {camara && puedeEscanear && <Camara onLeer={onLeerCamara} pausado={pausa} />}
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
                  <td>{r.rollo.tela}{r.rollo.color ? ` · ${r.rollo.color}` : ''}</td>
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
