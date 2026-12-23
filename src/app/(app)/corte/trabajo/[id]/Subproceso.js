'use client';

import { useState, useTransition } from 'react';
import { formatoFechaHora } from '@/lib/formato';
import { formatoDuracion } from '@/lib/corte';
import {
  NOMBRE_SUBPROCESO,
  QUE_HACE,
  ESTADOS_SUBPROCESO,
  SUBPROCESOS_OPCIONALES,
  CIERRES_TRAMO,
  estadoSubproceso,
  personasDe,
  nombresSubprocesos,
  alertaSubproceso,
} from '@/lib/trabajo';
import { subprocesoAction, corregirTramoAction } from '@/modules/ordenes-trabajo/actions';
import TiempoVivo, { useAhora } from '../TiempoVivo';

// Cargo que se sugiere primero en cada subproceso.
const CARGO_SUGERIDO = { TRAZO: 'Trazador', EXTENDIDO: 'Extendedor', CORTE: 'Cortador', CORTE_CENEFA: 'Cortador', TIQUETEO: 'Tiquetero' };

// "2026-12-11T14:30:00.000Z" -> "2026-12-11T09:30" (hora de Colombia, para los campos de fecha y hora).
const aHoraLocal = (iso) => (iso ? new Date(new Date(iso).getTime() - 5 * 3600 * 1000).toISOString().slice(0, 16) : '');
const duracionTramo = (t, ahora) => Math.max(0, Math.floor(((t.fin ? Date.parse(t.fin) : ahora) - Date.parse(t.inicio)) / 1000));

/** Quiénes estaban cuando se pausó por última vez (para proponerlos al continuar). */
function ultimosEnTrabajar(tramos) {
  // No se proponen los que salieron del subproceso.
  const cerrados = tramos.filter((t) => t.fin && (t.cierre === 'PAUSA' || t.cierre === 'JORNADA'));
  if (!cerrados.length) return [];
  const ultimo = Math.max(...cerrados.map((t) => Date.parse(t.fin)));
  return [...new Set(cerrados.filter((t) => Date.parse(t.fin) === ultimo).map((t) => t.cortador.id))];
}

/** Corrección de la hora de un tramo, con motivo. */
function CorregirTramo({ tramo, alTerminar }) {
  const [inicio, setInicio] = useState(aHoraLocal(tramo.inicio));
  const [fin, setFin] = useState(aHoraLocal(tramo.fin));
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const [enviando, iniciar] = useTransition();
  const guardar = () =>
    iniciar(async () => {
      setError('');
      const r = await corregirTramoAction(tramo.id, { inicio, fin, motivo });
      if (r?.ok) alTerminar();
      else setError(r?.error ?? 'No se pudo corregir');
    });
  return (
    <div className="corregir-tramo">
      <div className="rejilla">
        <div className="campo">
          <label htmlFor={`ini-${tramo.id}`}>Empezó</label>
          <input id={`ini-${tramo.id}`} type="datetime-local" value={inicio} onChange={(e) => setInicio(e.target.value)} />
        </div>
        <div className="campo">
          <label htmlFor={`fin-${tramo.id}`}>Terminó {tramo.fin ? '' : '(vacío = sigue trabajando)'}</label>
          <input id={`fin-${tramo.id}`} type="datetime-local" value={fin} onChange={(e) => setFin(e.target.value)} />
        </div>
        <div className="campo" style={{ gridColumn: 'span 2' }}>
          <label htmlFor={`mot-${tramo.id}`}>¿Por qué se corrige? *</label>
          <input id={`mot-${tramo.id}`} value={motivo} maxLength={300} placeholder="Ej.: se le olvidó pausar al salir a almorzar"
            onChange={(e) => setMotivo(e.target.value)} />
        </div>
      </div>
      {error && <p className="texto-error nota">{error}</p>}
      <div className="acciones-fila">
        <button type="button" className="pequeno" onClick={guardar} disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar corrección'}</button>
        <button type="button" className="secundario pequeno" onClick={alTerminar} disabled={enviando}>Cancelar</button>
      </div>
    </div>
  );
}

/**
 * Un subproceso de la orden de trabajo (Trazo, Extendido, Corte, Tiqueteo…): su tiempo, quién lo hace
 * y los botones para iniciar, pausar, sumar personas y terminar.
 */
export default function Subproceso({ ordenId, estadoOrden, sub, subprocesos, cortadores, ocupacion, ahoraServidor, puedeCorregir = false, children }) {
  const estado = estadoSubproceso(sub, subprocesos);
  const activos = sub.tramos.filter((t) => !t.fin).map((t) => t.cortador);
  const idsActivos = new Set(activos.map((p) => p.id));
  const editable = estadoOrden === 'EN_PROCESO' && estado !== 'TERMINADO' && estado !== 'BLOQUEADO';
  // Ocupada: la persona tiene tiempo corriendo en otra tarea (una sola a la vez).
  const ocupadaEn = (id) => (ocupacion[id] ?? []).filter((o) => !(o.ordenId === ordenId && o.tipo === sub.tipo));
  const [seleccion, setSeleccion] = useState(() =>
    estado === 'PAUSADO' ? ultimosEnTrabajar(sub.tramos).filter((id) => !ocupadaEn(id).length) : [],
  );
  const [error, setError] = useState('');
  const [corrigiendo, setCorrigiendo] = useState(null);
  const [nota, setNota] = useState(sub.nota ?? '');
  const [enviando, iniciar] = useTransition();
  const ahora = useAhora(activos.length > 0) ?? ahoraServidor;
  const alerta = estadoOrden === 'EN_PROCESO' ? alertaSubproceso(sub, ahora) : null;
  const personas = personasDe(sub, ahora);
  const nombre = NOMBRE_SUBPROCESO[sub.tipo];
  // Corte cenefa se puede quitar mientras nadie haya trabajado en él.
  const sePuedeSacar = estadoOrden === 'EN_PROCESO' && SUBPROCESOS_OPCIONALES.includes(sub.tipo) && !sub.iniciadoEn && !sub.tramos.length;

  // Personas que se pueden escoger: las activas, primero las del cargo de este subproceso.
  const sugerido = CARGO_SUGERIDO[sub.tipo];
  const disponibles = cortadores
    .filter((c) => !idsActivos.has(c.id))
    .sort((a, b) => (b.cargo === sugerido) - (a.cargo === sugerido) || a.nombre.localeCompare(b.nombre));

  const hacer = (accion, extra = {}, confirmar = null) => {
    if (confirmar && !window.confirm(confirmar)) return;
    setError('');
    iniciar(async () => {
      const r = await subprocesoAction(ordenId, sub.tipo, accion, extra);
      if (!r?.ok) setError(r?.error ?? 'No se pudo hacer');
      else if (accion === 'trabajar') setSeleccion([]);
    });
  };
  const alternar = (id) => {
    setError('');
    setSeleccion((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  };
  const trabajar = () => {
    if (!seleccion.length) {
      setError(`Escoge quién hace ${nombre} (marca al menos una persona)`);
      return;
    }
    hacer('trabajar', { personas: seleccion });
  };
  // "Ocupada en Extendido (OP 11902)": no se puede escoger hasta que termine o salga de esa tarea.
  const dondeMas = (id) =>
    ocupadaEn(id)
      .map((o) => `${NOMBRE_SUBPROCESO[o.tipo]}${o.ordenId === ordenId ? '' : ` (OP ${o.op})`}`)
      .join(', ');

  const textoBoton = estado === 'SIN_INICIAR' ? `▶ Iniciar ${nombre}` : estado === 'PAUSADO' ? '▶ Continuar' : '+ Sumar al personal';

  return (
    <section id={sub.tipo.toLowerCase()} className={`tarjeta subproceso ${estado}`}>
      <div className="subproceso-cabeza">
        <div>
          <h3>{nombre}</h3>
          <div className="nota">{QUE_HACE[sub.tipo]}</div>
        </div>
        <div className="subproceso-tiempo">
          <span className={`etiqueta estado-sub ${estado}`}>{ESTADOS_SUBPROCESO[estado]}</span>
          <TiempoVivo tramos={sub.tramos} ahoraServidor={ahoraServidor} />
        </div>
      </div>

      {alerta && <div className="alerta aviso" role="status">{alerta}</div>}
      {estado === 'BLOQUEADO' && estadoOrden === 'EN_PROCESO' && (
        <p className="nota">Se abre cuando el encargado de trazo termine el Trazo.</p>
      )}
      {estado === 'TERMINADO' && (
        <p className="nota" style={{ marginTop: 0 }}>Terminado el {formatoFechaHora(sub.terminadoEn)}</p>
      )}

      {activos.length > 0 && (
        <div className="trabajando-ahora">
          <span>Trabajando ahora:</span>
          {activos.map((p) => (
            <span key={p.id} className="chip-tela">
              {p.nombre}
              {editable && (
                <button type="button" className="quitar-trazo" aria-label={`${p.nombre} sale de ${nombre}`} disabled={enviando}
                  title="Sale de este subproceso (su tiempo se para)"
                  onClick={() => hacer('quitar', { persona: p.id }, `¿${p.nombre} sale de ${nombre}? Su tiempo se para; los demás siguen.`)}>✕</button>
              )}
            </span>
          ))}
        </div>
      )}

      {editable && (
        <div className="escoger-personal">
          <div className="etiqueta-campo">
            {estado === 'EN_CURSO' ? '¿Se suma alguien más?' : `¿Quién hace ${nombre}?`}
          </div>
          {disponibles.length === 0 ? (
            <p className="nota">No hay más personal activo. Regístralo en Corte → Cortadores.</p>
          ) : (
            <div className="lista-personal">
              {disponibles.map((c) => {
                const otras = dondeMas(c.id);
                return (
                  <label key={c.id} className={`persona-check${seleccion.includes(c.id) ? ' activo' : ''}${otras ? ' ocupada' : ''}`}
                    title={otras ? `Primero tiene que terminar o salir de ${otras}` : undefined}>
                    <input type="checkbox" checked={seleccion.includes(c.id)} disabled={Boolean(otras)} onChange={() => alternar(c.id)} />
                    <span>
                      {c.nombre}
                      <small>{otras ? `Ocupada en ${otras}` : c.cargo}</small>
                    </span>
                  </label>
                );
              })}
            </div>
          )}
          {error && <p className="texto-error nota" role="alert">{error}</p>}
          <div className="botones-subproceso">
            <button type="button" onClick={trabajar} disabled={enviando || (estado === 'EN_CURSO' && !seleccion.length)}>
              {enviando ? 'Un momento…' : textoBoton}
            </button>
            {estado === 'EN_CURSO' && (
              <button type="button" className="secundario" disabled={enviando}
                onClick={() => hacer('pausar', {}, `¿Pausar ${nombre}? Se para el tiempo de todos los que están en él.`)}>⏸ Pausar</button>
            )}
            {(estado === 'EN_CURSO' || estado === 'PAUSADO') && (
              <button type="button" className="terminar" disabled={enviando}
                onClick={() =>
                  hacer('terminar', {}, sub.tipo === 'TRAZO'
                    ? `¿Terminar el Trazo? Se para su tiempo y se abren ${nombresSubprocesos(subprocesos.map((s) => s.tipo).filter((t) => t !== 'TRAZO'))}.`
                    : `¿Terminar ${nombre}? Se para el tiempo de todos.`)
                }>✓ Terminar {nombre}</button>
            )}
          </div>
        </div>
      )}
      {!editable && error && <p className="texto-error nota" role="alert">{error}</p>}

      {estado === 'TERMINADO' && estadoOrden === 'EN_PROCESO' && (
        <button type="button" className="secundario pequeno" disabled={enviando}
          onClick={() => hacer('reabrir', {}, `¿Volver a abrir ${nombre}? Úsalo solo si se terminó por error.`)}>Reabrir {nombre}</button>
      )}

      {sePuedeSacar && (
        <div className="sacar-subproceso">
          <button type="button" className="secundario pequeno" disabled={enviando}
            onClick={() => hacer('sacar', {}, `¿Quitar ${nombre} de esta orden?`)}>Quitar {nombre} de esta orden</button>
        </div>
      )}

      {/* Lo propio de cada subproceso (en Extendido, los rollos que se escanean). */}
      {children}

      {personas.length > 0 && (
        <details className="detalle-tiempos">
          <summary>
            Personal y tiempos ({personas.map((p) => `${p.nombre} ${formatoDuracion(p.segundos)}`).join(' · ')})
          </summary>
          <div className="tabla-hoja">
            <table>
              <thead>
                <tr>
                  <th>Persona</th>
                  <th>Empezó</th>
                  <th>Terminó</th>
                  <th className="num">Duración</th>
                  <th>Cómo terminó</th>
                  {estadoOrden === 'EN_PROCESO' && puedeCorregir && <th></th>}
                </tr>
              </thead>
              <tbody>
                {sub.tramos.map((t) => (
                  <tr key={t.id}>
                    <td>{t.cortador.nombre}</td>
                    <td>{formatoFechaHora(t.inicio)}</td>
                    <td>{t.fin ? formatoFechaHora(t.fin) : <strong>trabajando</strong>}</td>
                    <td className="num">{formatoDuracion(duracionTramo(t, ahora))}</td>
                    <td>
                      {t.cierre ? CIERRES_TRAMO[t.cierre] ?? t.cierre : '—'}
                      {t.correcciones.map((c) => (
                        <div key={c.id} className="nota">
                          Corregido por {c.usuario} ({formatoFechaHora(c.creadoEn)}): {c.motivo}. Antes {formatoFechaHora(c.inicioAntes)} –{' '}
                          {c.finAntes ? formatoFechaHora(c.finAntes) : 'abierto'}
                        </div>
                      ))}
                    </td>
                    {estadoOrden === 'EN_PROCESO' && puedeCorregir && (
                      <td>
                        <button type="button" className="secundario pequeno" onClick={() => setCorrigiendo(corrigiendo === t.id ? null : t.id)}>
                          Corregir hora
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {corrigiendo && (
            <CorregirTramo key={corrigiendo} tramo={sub.tramos.find((t) => t.id === corrigiendo)} alTerminar={() => setCorrigiendo(null)} />
          )}
        </details>
      )}

      {(estadoOrden === 'EN_PROCESO' || sub.nota) && estado !== 'BLOQUEADO' && (
        <div className="campo nota-subproceso">
          <label htmlFor={`nota-${sub.tipo}`}>Nota de {nombre}</label>
          {estadoOrden === 'EN_PROCESO' ? (
            <div className="acciones-fila">
              <input id={`nota-${sub.tipo}`} value={nota} maxLength={1000} placeholder="Algo que quieran dejar anotado (opcional)"
                onChange={(e) => setNota(e.target.value)} />
              {nota !== (sub.nota ?? '') && (
                <button type="button" className="secundario pequeno" disabled={enviando} onClick={() => hacer('nota', { nota })}>Guardar nota</button>
              )}
            </div>
          ) : (
            <p style={{ margin: 0 }}>{sub.nota}</p>
          )}
        </div>
      )}
    </section>
  );
}
