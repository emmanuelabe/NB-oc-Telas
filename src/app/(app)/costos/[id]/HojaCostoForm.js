'use client';

import Link from 'next/link';
import { useEffect, useState, useTransition } from 'react';
import { datosBase, enLineas, enPesos, faltaEnFila, totalesHoja, totalFila } from '@/lib/costos';
import { guardarHojaCostoAction, subirFotoHojaAction } from '@/modules/costos/actions';
import CampoValor from '../CampoValor';

const NUEVA = {
  materiaPrima: { codigo: '', descripcion: '', ancho: '', consumo: null, precio: null, nota: '' },
  insumos: { codigo: '', descripcion: '', consumo: 1, precio: null, nota: '' },
  procesos: { tipo: '', clave: '', proveedor: 'DUMESA', descripcion: '', consumo: 1, precio: null, porTiempo: false, nota: '' },
};

/** Con cambios sin guardar pregunta antes de cerrar la página o de ir a otra por un enlace. */
function useAvisoAlSalir(activo) {
  useEffect(() => {
    if (!activo) return undefined;
    const alCerrar = (e) => e.preventDefault();
    const alTocar = (e) => {
      const a = e.target.closest?.('a[href]');
      if (!a || a.target === '_blank' || a.hasAttribute('download') || e.ctrlKey || e.metaKey) return;
      if (!window.confirm('La hoja tiene cambios sin guardar. ¿Salir y perderlos?')) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', alCerrar);
    document.addEventListener('click', alTocar, true);
    return () => {
      window.removeEventListener('beforeunload', alCerrar);
      document.removeEventListener('click', alTocar, true);
    };
  }, [activo]);
}

/** Valor en pesos como en la hoja de la empresa: el signo a la izquierda y el número a la derecha. */
const Pesos = ({ children }) => <div className="hc-pesos"><span>$</span>{children}</div>;

/** Un dato del encabezado, en el mismo punto que en la hoja de la empresa (medidas de una hoja de 700 de ancho). */
function Dato({ rotulo, x, y, valor, ancho, centro, children }) {
  const u = (n) => `calc(var(--u) * ${n})`;
  return (
    <>
      <span className="hc-rotulo" style={{ left: u(x), top: u(y) }}>{rotulo}</span>
      {valor !== undefined && <div className={`hc-valor ${centro ? 'hc-centro' : ''}`} style={{ left: u(valor), top: u(y), width: u(ancho) }}>{children}</div>}
    </>
  );
}

/** Hoja de costos calcada de la que usa la empresa. Se puede corregir todo; los totales cambian al escribir. */
export default function HojaCostoForm({ ordenId, calculada, guardada, cambios, textoGuardada }) {
  const [h, setH] = useState(guardada ?? { ...calculada, base: datosBase(calculada) });
  const [alDia, setAlDia] = useState(cambios.length === 0);
  const [cambio, setCambio] = useState(false); // hay algo sin guardar
  const [aviso, setAviso] = useState(null);
  const [enviando, iniciar] = useTransition();
  const t = totalesHoja(h);
  const poner = (x) => { setH((v) => ({ ...v, ...x })); setCambio(true); setAviso(null); };
  const ponerFila = (s, i, x) => poner({ [s]: h[s].map((f, k) => (k === i ? { ...f, ...x } : f)) });
  const quitar = (s, i) => poner({ [s]: h[s].filter((_, k) => k !== i) });
  const agregar = (s) => poner({ [s]: [...h[s], NUEVA[s]] });
  const guardar = () =>
    iniciar(async () => {
      const r = await guardarHojaCostoAction(ordenId, h);
      if (r?.ok) setCambio(false);
      setAviso(r?.ok ? { ok: 'Hoja de costos guardada.' } : { error: r?.error ?? 'No se pudo guardar' });
    });
  const recalcular = () => {
    if (window.confirm('¿Llenar la hoja otra vez con los consumos, tiempos y precios de hoy? Se pierde lo que se haya cambiado a mano hasta que guardes.')) {
      poner({ ...calculada, base: datosBase(calculada) });
      setAlDia(true);
    }
  };
  useAvisoAlSalir(cambio);
  const subirFoto = (e) => {
    const [archivo] = e.target.files;
    e.target.value = '';
    if (!archivo) return;
    iniciar(async () => {
      const datos = new FormData();
      datos.set('foto', archivo);
      const r = await subirFotoHojaAction(datos).catch(() => null);
      if (r?.ok) poner({ foto: r.url });
      else setAviso({ error: r?.error ?? 'No se pudo subir la foto. Prueba con una de menos de 5 MB' });
    });
  };
  const texto = (s, i, campo, etiqueta, max = 200) => (
    <input value={h[s][i][campo]} maxLength={max} onChange={(e) => ponerFila(s, i, { [campo]: e.target.value })} aria-label={etiqueta} />
  );
  // La descripción crece hacia abajo para que se lea completa, también impresa.
  const parrafo = (s, i, etiqueta) => (
    <textarea rows={1} value={h[s][i].descripcion} maxLength={200} onChange={(e) => ponerFila(s, i, { descripcion: e.target.value.replace(/\s*\n\s*/g, ' ') })} aria-label={etiqueta} />
  );
  // Lo que salió de los tiempos deja de serlo si se escribe a mano.
  const aMano = (f) => (f.porTiempo ? { porTiempo: false, descripcion: '', nota: 'Escrito a mano' } : {});
  const cierre = (s, i, f, nombre) => (
    <>
      <td className="hc-centro"><CampoValor valor={f.consumo} alCambiar={(v) => ponerFila(s, i, { consumo: v, ...aMano(f) })} aria-label={`Consumo de ${nombre}`} className={f.consumo === null ? 'falta' : ''} /></td>
      <td><Pesos><CampoValor valor={f.precio} alCambiar={(v) => ponerFila(s, i, { precio: v, ...aMano(f) })} aria-label={`Precio de ${nombre}`} className={f.precio === null && f.consumo !== 0 ? 'falta' : ''} /></Pesos></td>
      <td><Pesos>{faltaEnFila(f) ? '' : totalFila(f) === 0 ? '-' : enPesos(totalFila(f)).slice(2)}</Pesos></td>
      <td className="no-imprimir hc-quitar"><button type="button" className="pequeno secundario" aria-label={`Quitar ${nombre}`} onClick={() => quitar(s, i)}>✕</button></td>
    </>
  );
  /** Una tabla de la hoja: título gris, encabezados, filas y total. anchos: los de la hoja de la empresa, de 700. */
  const seccion = (titulo, anchos, columnas, filas, total) => (
    <table className="hc-tabla">
      <colgroup>{[...anchos, 102, 102, 115].map((w, i) => <col key={i} style={{ width: `calc(var(--u) * ${w})` }} />)}<col className="hc-col-quitar no-imprimir" /></colgroup>
      <thead>
        <tr><th className="hc-titulo" colSpan={anchos.length + 3}>{titulo}</th></tr>
        <tr>{[...columnas, 'CONSUMO', 'PRECIO', 'TOTAL'].map((c) => <th key={c}>{c}</th>)}</tr>
      </thead>
      <tbody>{filas}</tbody>
      <tfoot><tr><td colSpan={anchos.length + 2}>TOTAL {titulo}</td><td><Pesos>{total === 0 ? '-' : enPesos(total).slice(2)}</Pesos></td></tr></tfoot>
    </table>
  );
  const notas = ['materiaPrima', 'insumos', 'procesos'].flatMap((s) => h[s].filter((f) => f.nota).map((f) => ({ que: s === 'procesos' ? f.tipo : f.descripcion, nota: f.nota })));
  const lineas = enLineas(h.descripcion);
  // Para que impresa quepa en una hoja aunque tenga muchas filas.
  const filas = h.materiaPrima.length + h.insumos.length + h.procesos.length;
  const alto = 1.2 * (310 + 21 * (filas + 9 + lineas.length - 3)); // en pantalla; en una carta caben unos 950
  const zoom = Math.max(0.5, Math.min(0.86, 950 / alto));

  return (
    <>
      <div className="no-imprimir">
        {textoGuardada && <p className="nota">{textoGuardada} Conserva los valores de ese día.</p>}
        {!alDia && (
          <div className="alerta aviso">
            Esta hoja ya no coincide con los datos de hoy. {cambios.slice(0, 6).join('. ')}{cambios.length > 6 ? '…' : '.'} Para usarlos, toca &quot;Volver a llenar con los datos de hoy&quot; y guarda.
          </div>
        )}
        {!guardada && <div className="alerta aviso">Esta hoja se llenó sola y todavía no se ha guardado. Revisen lo marcado en amarillo.</div>}
        {!calculada.confeccionTerminada && <div className="alerta aviso">Confección todavía no termina esta referencia: el costo puede subir cuando registren más tiempo. <Link href={`/confeccion/${ordenId}`}>Ver los tiempos</Link></div>}
        {h.minutoIncompleto && <div className="alerta aviso">El valor del minuto no es definitivo porque le faltan datos. <Link href="/costos/minuto">Completar los datos</Link></div>}
      </div>

      <div className="tarjeta hc-marco">
        <article className="hoja-costos" style={{ '--zoom': zoom }}>
          <header className="hc-cabeza">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <div className="hc-marca"><img src="/marca/logo.png" alt="Nauty Blue" /></div>
            <h2>HOJA DE COSTOS</h2>
            <label className="hc-foto" title="Toca para poner la foto de la prenda">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {h.foto || h.dibujo ? <img src={h.foto || h.dibujo} alt="Foto de la prenda" /> : <span className="no-imprimir">Toca para poner la foto</span>}
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={subirFoto} disabled={enviando} aria-label="Foto de la prenda" />
            </label>
            <Dato rotulo="FECHA:" x={467} valor={517} ancho={183} y={24} centro>
              {h.fecha ? h.fecha.slice(2).split('-').reverse().join('/') : ''}
              <input type="date" value={h.fecha} onChange={(e) => poner({ fecha: e.target.value })} aria-label="Fecha" />
            </Dato>
            <Dato rotulo="SEGMENTO:" x={215} valor={313} ancho={239} y={76}><input value={h.segmento} maxLength={80} onChange={(e) => poner({ segmento: e.target.value })} aria-label="Segmento" /></Dato>
            <Dato rotulo="CATEGORIA:" x={215} valor={313} ancho={239} y={108}><input value={h.categoria} maxLength={80} onChange={(e) => poner({ categoria: e.target.value })} aria-label="Categoría" /></Dato>
            <Dato rotulo="REFERENCIA:" x={215} valor={313} ancho={137} y={172}>{h.referencia}</Dato>
            <Dato rotulo="OP:" x={487} valor={517} ancho={137} y={172}>{h.op}</Dato>
            <Dato rotulo="DESCRIPCION" x={215} y={204} />
            <Dato rotulo="UNIDADES:" x={444} valor={517} ancho={137} y={204}>{h.unidades ?? ''}</Dato>
            <div className="hc-descripcion">{lineas.map((l, i) => <div key={i}>{l}</div>)}</div>
          </header>

          {seccion('MATERIA PRIMA', [68, 211, 102], ['CODIGO', 'DESCRIPCION', 'ANCHO'], h.materiaPrima.map((f, i) => (
            <tr key={i}>
              <td>{texto('materiaPrima', i, 'codigo', 'Código', 40)}</td>
              <td className="hc-centro">{parrafo('materiaPrima', i, 'Tela')}</td>
              <td className="hc-centro">{texto('materiaPrima', i, 'ancho', 'Ancho', 30)}</td>
              {cierre('materiaPrima', i, f, f.descripcion || 'la tela')}
            </tr>
          )), t.materiaPrima)}
          {seccion('INSUMOS', [68, 313], ['CODIGO', 'DESCRIPCION'], h.insumos.map((f, i) => (
            <tr key={i}>
              <td>{texto('insumos', i, 'codigo', 'Código', 40)}</td>
              <td>{parrafo('insumos', i, 'Insumo')}</td>
              {cierre('insumos', i, f, f.descripcion || 'el insumo')}
            </tr>
          )), t.insumos)}
          {seccion('PROCESOS', [143, 102, 136], ['TIPO PROCESO', 'PROVEEDOR', 'DESCRIPCION'], h.procesos.map((f, i) => (
            <tr key={i}>
              <td>{f.clave ? <span className="hc-fijo">{f.tipo}</span> : texto('procesos', i, 'tipo', 'Proceso', 80)}</td>
              <td className="hc-centro">{texto('procesos', i, 'proveedor', 'Proveedor', 80)}</td>
              <td className="hc-centro">{parrafo('procesos', i, 'Descripción')}</td>
              {cierre('procesos', i, f, f.tipo || 'el proceso')}
            </tr>
          )), t.procesos)}
        </article>
      </div>

      <div className="no-imprimir hc-pie">
        <div className="acciones-fila">
          <button type="button" className="pequeno secundario" onClick={() => agregar('materiaPrima')}>+ Agregar tela</button>
          <button type="button" className="pequeno secundario" onClick={() => agregar('insumos')}>+ Agregar insumo</button>
          <button type="button" className="pequeno secundario" onClick={() => agregar('procesos')}>+ Agregar proceso</button>
        </div>
        <div className="formato-total">
          <div><span>Costo total por prenda{t.faltan > 0 || h.minutoIncompleto ? ' (faltan datos)' : ''}</span><strong>{enPesos(t.prenda)}</strong></div>
          {t.orden !== null && <div><span>Costo de las {h.unidades} prendas</span><strong>{enPesos(t.orden)}</strong></div>}
        </div>
        {notas.length > 0 && (
          <details className="tarjeta">
            <summary>De dónde sale cada valor</summary>
            <ul>{notas.map((n, i) => <li key={i}><strong>{n.que}</strong>: {n.nota}</li>)}</ul>
          </details>
        )}
        {t.faltan > 0 && <div className="alerta aviso">{t.faltan === 1 ? 'Falta 1 fila' : `Faltan ${t.faltan} filas`} por completar (en amarillo). Si la prenda no lleva algo, escribe 0 en el consumo o quita la fila.</div>}
        {aviso?.error && <div className="alerta error" role="alert">{aviso.error}</div>}
        {aviso?.ok && <div className="alerta ok" role="status">{aviso.ok}</div>}
        <div className="acciones-fila">
          <button type="button" onClick={guardar} disabled={enviando || (Boolean(guardada) && !cambio)}>{enviando ? 'Guardando…' : guardada && !cambio ? 'Guardada' : 'Guardar hoja'}</button>
          <button type="button" className="secundario" onClick={() => window.print()}>🖨 Imprimir</button>
          {guardada && !cambio && <a href={`/costos/${ordenId}/descargar`} className="boton secundario" download>⬇ Descargar Excel</a>}
          {guardada && <button type="button" className="secundario" onClick={recalcular}>Volver a llenar con los datos de hoy</button>}
        </div>
        {(!guardada || cambio) && <p className="nota">El Excel se descarga cuando la hoja está guardada.</p>}
      </div>
    </>
  );
}
