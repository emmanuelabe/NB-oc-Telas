'use client';

import { useEffect, useState, useTransition } from 'react';
import { diaDe, diaTexto, horaDe, horaTexto, MAX_PERSONAS, minutosSesion, quedoAbierta, resumenConfeccion, textoMinutos } from '@/lib/confeccion';
import { eliminarSesionAction, guardarSesionAction, iniciarSesionAction, terminarSesionAction } from '@/modules/confeccion/actions';

/**
 * Sesiones de trabajo de una referencia. La supervisora escoge el proceso y cuántas personas, y puede
 * iniciar con la hora de este momento o escribir las horas (también de un día anterior).
 */
export default function Sesiones({ ordenId, abierta, sesiones, procesos, hoy, ahora }) {
  const [editando, setEditando] = useState(null); // id de la sesión que se corrige
  const [error, setError] = useState('');
  const [enviando, iniciar] = useTransition();
  // El tiempo de las sesiones en curso avanza solo.
  const [momento, setMomento] = useState(ahora);
  const enCurso = sesiones.some((s) => !s.fin);
  useEffect(() => {
    setMomento(ahora);
    if (!enCurso) return undefined;
    const reloj = setInterval(() => setMomento(Date.now()), 20_000);
    return () => clearInterval(reloj);
  }, [ahora, enCurso]);

  const hacer = (accion, alTerminar) =>
    iniciar(async () => {
      const r = await accion();
      setError(r?.ok ? '' : r?.error ?? 'No se pudo guardar');
      if (r?.ok) alTerminar?.();
    });
  const total = resumenConfeccion(sesiones, momento);

  return (
    <>
      {abierta && <NuevaSesion {...{ ordenId, procesos, hoy }} />}
      <h2>Sesiones <span className="cuenta-seccion">{sesiones.length}</span></h2>
      {error && <div className="alerta error" role="alert">{error}</div>}
      {sesiones.length === 0 ? (
        <p className="nota">Todavía no hay sesiones. Inicia la primera arriba.</p>
      ) : (
        <div className="tarjeta" style={{ padding: 0 }}>
          <table className="tabla-apilable">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Proceso</th>
                <th className="num">Personas</th>
                <th>Empezaron</th>
                <th>Terminaron</th>
                <th className="num">Descanso</th>
                <th className="num">Minutos</th>
                {abierta && <th></th>}
              </tr>
            </thead>
            <tbody>
              {sesiones.map((s) => {
                const olvidada = quedoAbierta(s, momento);
                const m = minutosSesion(s, momento);
                if (editando === s.id) {
                  return (
                    <tr key={s.id}>
                      <td colSpan={8}>
                        <FormSesion procesos={procesos.some((p) => p.id === s.proceso.id) ? procesos : [...procesos, s.proceso]}
                          inicial={{ procesoId: s.proceso.id, personas: s.personas, dia: diaDe(s.inicio), desde: horaDe(s.inicio), hasta: horaDe(s.fin), nota: s.nota }}
                          enviando={enviando} textoBoton="Guardar" hoy={hoy}
                          alGuardar={(datos) => hacer(() => guardarSesionAction(ordenId, s.id, datos), () => setEditando(null))}
                          alCancelar={() => { setEditando(null); setError(''); }} />
                      </td>
                    </tr>
                  );
                }
                return (
                  <tr key={s.id}>
                    <td data-label="Fecha">{diaTexto(diaDe(s.inicio))}</td>
                    <td data-label="Proceso"><strong>{s.proceso.nombre}</strong>{s.nota && <div className="nota">{s.nota}</div>}</td>
                    <td data-label="Personas" className="num">{s.personas}</td>
                    <td data-label="Empezaron" className="sin-partir">{horaTexto(s.inicio)}</td>
                    <td data-label="Terminaron" className="sin-partir">
                      {s.fin ? horaTexto(s.fin) : olvidada ? <span className="etiqueta ficha-cambiada">Falta la hora</span> : <span className="etiqueta EN_CURSO">En curso</span>}
                    </td>
                    <td data-label="Descanso" className="num">{m.descanso ? `−${m.descanso} min` : '—'}</td>
                    <td data-label="Minutos" className="num"><strong>{olvidada ? '—' : textoMinutos(m.minutos)}</strong></td>
                    {abierta && (
                      <td className="celda-accion">
                        <div className="acciones-fila">
                          {!s.fin && !olvidada && (
                            <button type="button" className="pequeno" disabled={enviando} onClick={() => hacer(() => terminarSesionAction(ordenId, s.id))}>■ Terminar ahora</button>
                          )}
                          <button type="button" className={`pequeno ${olvidada ? '' : 'secundario'}`} disabled={enviando} onClick={() => { setEditando(s.id); setError(''); }}>
                            {olvidada ? 'Anotar la hora' : 'Corregir'}
                          </button>
                          <button type="button" className="pequeno peligro" disabled={enviando}
                            onClick={() => window.confirm(`¿Eliminar esta sesión de ${s.proceso.nombre}?`) && hacer(() => eliminarSesionAction(ordenId, s.id))}>
                            Eliminar
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={6}>Total</td>
                <td className="num">{textoMinutos(total.minutos)}</td>
                {abierta && <td></td>}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </>
  );
}

/** Formulario de arriba: iniciar ahora, o escribir las horas de una sesión que ya pasó. */
function NuevaSesion({ ordenId, procesos, hoy }) {
  const [modo, setModo] = useState('ahora');
  const [procesoId, setProceso] = useState('');
  const [personas, setPersonas] = useState('');
  const [error, setError] = useState('');
  const [enviando, iniciar] = useTransition();
  const [vez, setVez] = useState(0); // al guardar, el formulario de horas queda limpio
  const hacer = (accion) =>
    iniciar(async () => {
      const r = await accion();
      setError(r?.ok ? '' : r?.error ?? 'No se pudo guardar');
      if (r?.ok) {
        setPersonas('');
        setVez((v) => v + 1);
      }
    });
  return (
    <section className="tarjeta">
      <h2>Nueva sesión</h2>
      <div className="atajos-periodo" style={{ margin: '0 0 1rem' }} role="group" aria-label="Cómo anotar la hora">
        <button type="button" className={`pequeno ${modo === 'ahora' ? '' : 'secundario'}`} aria-pressed={modo === 'ahora'} onClick={() => setModo('ahora')}>Empiezan ahora</button>
        <button type="button" className={`pequeno ${modo === 'horas' ? '' : 'secundario'}`} aria-pressed={modo === 'horas'} onClick={() => setModo('horas')}>Escribir las horas</button>
      </div>
      {error && <div className="alerta error" role="alert">{error}</div>}
      {modo === 'ahora' ? (
        <form className="conf-form" onSubmit={(e) => { e.preventDefault(); hacer(() => iniciarSesionAction(ordenId, { procesoId, personas })); }}>
          <Proceso id="ahora-proceso" procesos={procesos} valor={procesoId} alCambiar={setProceso} />
          <Personas id="ahora-personas" valor={personas} alCambiar={setPersonas} />
          <button type="submit" disabled={enviando}>{enviando ? 'Un momento…' : '▶ Iniciar ahora'}</button>
        </form>
      ) : (
        <FormSesion key={vez} procesos={procesos} hoy={hoy} enviando={enviando} textoBoton="Guardar sesión"
          inicial={{ procesoId, personas, dia: hoy, desde: '', hasta: '', nota: '' }}
          alGuardar={(datos) => { setProceso(datos.procesoId); hacer(() => guardarSesionAction(ordenId, null, datos)); }} />
      )}
      <p className="nota" style={{ marginBottom: 0 }}>Si cambia el número de personas, termina la sesión e inicia otra con el número nuevo.</p>
    </section>
  );
}

const Proceso = ({ id, procesos, valor, alCambiar }) => (
  <div className="campo">
    <label htmlFor={id}>Proceso</label>
    <select id={id} value={valor} onChange={(e) => alCambiar(e.target.value)} required>
      <option value="">Selecciona…</option>
      {procesos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
    </select>
  </div>
);
const Personas = ({ id, valor, alCambiar }) => (
  <div className="campo conf-corto">
    <label htmlFor={id}>¿Cuántas personas?</label>
    <input id={id} type="number" inputMode="numeric" min={1} max={MAX_PERSONAS} step={1} value={valor} onChange={(e) => alCambiar(e.target.value)} required />
  </div>
);

/** Una sesión con sus horas escritas a mano (nueva o para corregir). Sin hora de fin queda en curso. */
function FormSesion({ inicial, procesos, hoy, enviando, textoBoton, alGuardar, alCancelar }) {
  const [d, setD] = useState({ ...inicial, procesoId: String(inicial.procesoId), personas: String(inicial.personas) });
  const poner = (campo) => (e) => setD((x) => ({ ...x, [campo]: e?.target ? e.target.value : e }));
  const p = `s${inicial.desde}-${alCancelar ? 'editar' : 'nueva'}`;
  return (
    <form className="conf-form" onSubmit={(e) => { e.preventDefault(); alGuardar(d); }}>
      <Proceso id={`${p}-proceso`} procesos={procesos} valor={d.procesoId} alCambiar={poner('procesoId')} />
      <Personas id={`${p}-personas`} valor={d.personas} alCambiar={poner('personas')} />
      <div className="campo conf-corto"><label htmlFor={`${p}-dia`}>Fecha</label><input id={`${p}-dia`} type="date" max={hoy} value={d.dia} onChange={poner('dia')} required /></div>
      <div className="campo conf-corto"><label htmlFor={`${p}-desde`}>Empezaron</label><input id={`${p}-desde`} type="time" value={d.desde} onChange={poner('desde')} required /></div>
      <div className="campo conf-corto"><label htmlFor={`${p}-hasta`}>Terminaron</label><input id={`${p}-hasta`} type="time" value={d.hasta} onChange={poner('hasta')} required={d.dia !== hoy} /></div>
      <div className="campo"><label htmlFor={`${p}-nota`}>Nota (opcional)</label><input id={`${p}-nota`} maxLength={300} value={d.nota} onChange={poner('nota')} autoComplete="off" /></div>
      <div className="acciones-fila">
        <button type="submit" disabled={enviando}>{enviando ? 'Guardando…' : textoBoton}</button>
        {alCancelar && <button type="button" className="secundario" onClick={alCancelar}>Cancelar</button>}
      </div>
    </form>
  );
}
