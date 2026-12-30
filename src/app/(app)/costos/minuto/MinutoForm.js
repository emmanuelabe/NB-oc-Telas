'use client';

import { useState, useTransition } from 'react';
import { APORTES, AREAS, enPesos, SALARIO_MINIMO, valorMinuto } from '@/lib/costos';
import { textoMinutos } from '@/lib/confeccion';
import { guardarParametrosAction } from '@/modules/costos/actions';
import CampoValor from '../CampoValor';

const lista = new Intl.ListFormat('es', { type: 'conjunction' });
const unDecimal = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 });

/** Datos del mes con que se calcula el valor del minuto de cada área. El resultado cambia mientras se escribe. */
export default function MinutoForm({ inicial, registrados }) {
  const { guardado, ...datos } = inicial;
  const [p, setP] = useState(datos);
  const [aviso, setAviso] = useState(null);
  const [enviando, iniciar] = useTransition();
  const poner = (cambio) => { setAviso(null); setP((x) => ({ ...x, ...cambio })); };
  const ponerArea = (a, cambio) => poner({ areas: { ...p.areas, [a]: { ...p.areas[a], ...cambio } } });
  const conf = valorMinuto(p, 'CONFECCION');
  const pagados = (p.areas.CONFECCION.personas ?? 0) * conf.minutosPagados;

  const guardar = (e) => {
    e.preventDefault();
    iniciar(async () => {
      const r = await guardarParametrosAction(p);
      setAviso(r?.ok ? { ok: 'Guardado. Las hojas de costos que ya estaban guardadas no cambian; las demás usan este valor.' } : { error: r?.error ?? 'No se pudo guardar' });
    });
  };

  return (
    <form onSubmit={guardar} className="costos-form">
      {!guardado && (
        <div className="alerta aviso">
          Los porcentajes y el auxilio de transporte son los de ley de {SALARIO_MINIMO.anio}. El sueldo, las personas, el tiempo aprovechado y los gastos del mes los deben escribir ustedes con
          las cifras reales: mientras falte alguno, el valor del minuto no es definitivo. Si un gasto no lo tienen, escriban 0.
        </div>
      )}

      <section className="tarjeta">
        <h2>Lo que es igual para todas las personas</h2>
        <div className="rejilla">
          <Campo titulo="Horas que se trabajan por semana" valor={p.horasSemana} alCambiar={(v) => poner({ horasSemana: v })} nota="La ley permite máximo 42." />
          <Campo titulo="Tiempo aprovechado (%)" valor={p.aprovechamiento} alCambiar={(v) => poner({ aprovechamiento: v })}
            nota="De cada 100 minutos que se pagan, cuántos se pasan haciendo prendas. Lo demás son festivos, permisos, descansos y esperas." />
          <Campo titulo="Auxilio de transporte ($ al mes)" valor={p.auxilio} alCambiar={(v) => poner({ auxilio: v })} />
          <Campo titulo="Dotación por persona ($ al mes)" valor={p.dotacion} alCambiar={(v) => poner({ dotacion: v })} nota="Lo que cuestan las 3 entregas del año, dividido en 12." />
        </div>
        {registrados > 0 && (
          <p className="nota">
            En los últimos 30 días se registraron {textoMinutos(registrados)} de trabajo en Confección, sumando a todas las personas
            {pagados > 0 && `: es el ${unDecimal.format((registrados / pagados) * 100)} % de lo que se paga en un mes a ${p.areas.CONFECCION.personas} personas`}.
          </p>
        )}
        <details>
          <summary>Prestaciones y aportes de ley</summary>
          <div className="rejilla" style={{ marginTop: '.9rem' }}>
            {Object.entries(APORTES).map(([k, x]) => (
              <Campo key={k} titulo={`${x.nombre} (%)`} valor={p.aportes[k]} alCambiar={(v) => poner({ aportes: { ...p.aportes, [k]: v ?? 0 } })} />
            ))}
          </div>
          <p className="nota">Salud, SENA e ICBF están en 0 porque las empresas no los pagan por quienes ganan menos de 10 salarios mínimos (artículo 114-1 del Estatuto Tributario). Confírmenlo con su contador.</p>
        </details>
      </section>

      <div className="costos-areas">
        {Object.entries(AREAS).map(([a, nombre]) => {
          const area = p.areas[a];
          const v = valorMinuto(p, a);
          const ponerGasto = (i, cambio) => ponerArea(a, { gastos: area.gastos.map((g, k) => (k === i ? { ...g, ...cambio } : g)) });
          return (
            <section className="tarjeta" key={a}>
              <h2>{nombre}</h2>
              <div className="rejilla">
                <Campo titulo="Sueldo de una persona ($ al mes)" valor={area.salario} alCambiar={(x) => ponerArea(a, { salario: x })}
                  nota={`Si ganan distinto, el promedio. El mínimo de ${SALARIO_MINIMO.anio} es ${enPesos(SALARIO_MINIMO.valor)}.`} />
                <Campo titulo="Personas que hacen prendas" valor={area.personas} alCambiar={(x) => ponerArea(a, { personas: x })} nota="Sin contar supervisión ni oficios varios: esos van en los gastos." />
              </div>
              <h3>Gastos del área en un mes</h3>
              <ul className="costos-gastos">
                {area.gastos.map((g, i) => (
                  <li key={i}>
                    <textarea rows={1} value={g.nombre} maxLength={80} onChange={(e) => ponerGasto(i, { nombre: e.target.value.replace(/\n/g, ' ') })} aria-label={`Nombre del gasto ${i + 1}`} />
                    <CampoValor valor={g.valor} alCambiar={(x) => ponerGasto(i, { valor: x })} aria-label={`Valor de ${g.nombre || `gasto ${i + 1}`}`} placeholder="$ al mes" />
                    <button type="button" className="pequeno secundario" aria-label={`Quitar ${g.nombre || `gasto ${i + 1}`}`} onClick={() => ponerArea(a, { gastos: area.gastos.filter((_, k) => k !== i) })}>✕</button>
                  </li>
                ))}
              </ul>
              <button type="button" className="secundario pequeno" onClick={() => ponerArea(a, { gastos: [...area.gastos, { nombre: '', valor: null }] })}>+ Agregar gasto</button>

              <div className="costos-resultado">
                <dl>
                  <div><dt>Una persona cuesta al mes</dt><dd>{area.salario ? enPesos(Math.round(v.porPersona)) : '—'}</dd></div>
                  <div><dt>Minutos trabajados por persona al mes</dt><dd>{v.minutosMes ? textoMinutos(v.minutosMes) : '—'}</dd></div>
                  <div><dt>Minuto de mano de obra</dt><dd>{enPesos(v.manoObra)}</dd></div>
                  <div><dt>Minuto de gastos ({enPesos(v.gastosMes)} al mes)</dt><dd>{enPesos(v.indirecto)}</dd></div>
                  <div className="total"><dt>Valor del minuto de {nombre}</dt><dd>{enPesos(v.total)}</dd></div>
                </dl>
                {v.faltan.length > 0 && <p className="alerta aviso">No es definitivo: falta {lista.format(v.faltan)}.</p>}
              </div>
              {area.salario > 0 && (
                <details>
                  <summary>Ver cuánto cuesta una persona</summary>
                  <table style={{ marginTop: '.6rem' }}><tbody>{v.detalle.map((d) => <tr key={d.nombre}><td>{d.nombre}</td><td className="num">{enPesos(Math.round(d.valor))}</td></tr>)}</tbody></table>
                </details>
              )}
            </section>
          );
        })}
      </div>
      {aviso?.error && <div className="alerta error" role="alert">{aviso.error}</div>}
      {aviso?.ok && <div className="alerta ok" role="status">{aviso.ok}</div>}
      <button type="submit" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar'}</button>
    </form>
  );
}

function Campo({ titulo, nota, valor, alCambiar }) {
  return (
    <label className="campo">
      <span className="costos-rotulo">{titulo}</span>
      <CampoValor valor={valor} alCambiar={alCambiar} />
      {nota && <span className="nota">{nota}</span>}
    </label>
  );
}
