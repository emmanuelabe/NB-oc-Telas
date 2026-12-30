'use client';

import Link from 'next/link';
import { useEffect, useState, useTransition } from 'react';
import { datosBase, enPesos, faltaEnFila, totalesHoja, totalFila } from '@/lib/costos';
import { guardarHojaCostoAction } from '@/modules/costos/actions';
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

/** Hoja de costos con el formato de la empresa. Se puede corregir todo; los totales cambian al escribir. */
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
  const texto = (s, i, campo, etiqueta, max = 200) => (
    <input value={h[s][i][campo]} maxLength={max} onChange={(e) => ponerFila(s, i, { [campo]: e.target.value })} aria-label={etiqueta} />
  );
  // La descripción crece hacia abajo para que se lea completa, también impresa.
  const parrafo = (s, i, etiqueta) => (
    <textarea rows={1} value={h[s][i].descripcion} maxLength={200} onChange={(e) => ponerFila(s, i, { descripcion: e.target.value.replace(/\s*\n\s*/g, ' ') })} aria-label={etiqueta} />
  );
  const cierre = (s, i, f, nombre) => (
    <>
      <td className="num"><CampoValor valor={f.consumo} alCambiar={(v) => ponerFila(s, i, { consumo: v, ...(f.porTiempo ? { porTiempo: false, descripcion: '', nota: 'Escrito a mano' } : {}) })} aria-label={`Consumo de ${nombre}`} className={f.consumo === null ? 'falta' : ''} /></td>
      <td className="num"><CampoValor valor={f.precio} alCambiar={(v) => ponerFila(s, i, { precio: v, ...(f.porTiempo ? { porTiempo: false, descripcion: '', nota: 'Escrito a mano' } : {}) })} aria-label={`Precio de ${nombre}`} className={f.precio === null && f.consumo !== 0 ? 'falta' : ''} /></td>
      <td className="num hc-total">{faltaEnFila(f) ? '—' : enPesos(totalFila(f))}</td>
      <td className="no-imprimir hc-quitar"><button type="button" className="pequeno secundario" aria-label={`Quitar ${nombre}`} onClick={() => quitar(s, i)}>✕</button></td>
    </>
  );
  const agregar = (s, que) => (
    <tr className="no-imprimir"><td colSpan={7}><button type="button" className="pequeno secundario" onClick={() => poner({ [s]: [...h[s], NUEVA[s]] })}>+ Agregar {que}</button></td></tr>
  );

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

      <article className="tarjeta hoja-costos">
        <header className="hc-cabeza">
          <div className="hc-marca">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/marca/logo.png" alt="Nauty Blue" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <div className="hc-foto">{h.dibujo && <img src={h.dibujo} alt="Dibujo de la prenda" />}</div>
          </div>
          <div className="hc-datos">
            <h2>HOJA DE COSTOS</h2>
            <label><span>FECHA:</span><input type="date" value={h.fecha} onChange={(e) => poner({ fecha: e.target.value })} /></label>
            <label><span>SEGMENTO:</span><input value={h.segmento} maxLength={80} onChange={(e) => poner({ segmento: e.target.value })} /></label>
            <label><span>CATEGORIA:</span><input value={h.categoria} maxLength={80} onChange={(e) => poner({ categoria: e.target.value })} /></label>
            <div><span>REFERENCIA:</span><strong>{h.referencia}</strong></div>
            <div><span>OP:</span><strong>{h.op}</strong></div>
            <div><span>UNIDADES:</span><strong>{h.unidades ?? '—'}</strong></div>
            <div className="ancho"><span>DESCRIPCION:</span>{h.descripcion}</div>
          </div>
        </header>

        <div className="tabla-contenedor">
          <table className="hc-tabla">
            <caption>MATERIA PRIMA</caption>
            <thead><tr><th>CODIGO</th><th className="hc-nombre">DESCRIPCION</th><th>ANCHO</th><th>CONSUMO</th><th>PRECIO</th><th>TOTAL</th><th className="no-imprimir"></th></tr></thead>
            <tbody>
              {h.materiaPrima.map((f, i) => (
                <tr key={i}>
                  <td>{texto('materiaPrima', i, 'codigo', 'Código', 40)}</td>
                  <td>{parrafo('materiaPrima', i, 'Tela')}{f.nota && <div className="nota no-imprimir">{f.nota}</div>}</td>
                  <td className="num">{texto('materiaPrima', i, 'ancho', 'Ancho', 30)}</td>
                  {cierre('materiaPrima', i, f, f.descripcion || 'la tela')}
                </tr>
              ))}
              {agregar('materiaPrima', 'tela')}
            </tbody>
            <tfoot><tr><td colSpan={5}>TOTAL MATERIA PRIMA</td><td>{enPesos(t.materiaPrima)}</td><td className="no-imprimir"></td></tr></tfoot>
          </table>

          <table className="hc-tabla">
            <caption>INSUMOS</caption>
            <thead><tr><th>CODIGO</th><th className="hc-nombre" colSpan={2}>DESCRIPCION</th><th>CONSUMO</th><th>PRECIO</th><th>TOTAL</th><th className="no-imprimir"></th></tr></thead>
            <tbody>
              {h.insumos.map((f, i) => (
                <tr key={i}>
                  <td>{texto('insumos', i, 'codigo', 'Código', 40)}</td>
                  <td colSpan={2}>{parrafo('insumos', i, 'Insumo')}{f.nota && <div className="nota no-imprimir">{f.nota}</div>}</td>
                  {cierre('insumos', i, f, f.descripcion || 'el insumo')}
                </tr>
              ))}
              {agregar('insumos', 'insumo')}
            </tbody>
            <tfoot><tr><td colSpan={5}>TOTAL INSUMOS</td><td>{enPesos(t.insumos)}</td><td className="no-imprimir"></td></tr></tfoot>
          </table>

          <table className="hc-tabla">
            <caption>PROCESOS</caption>
            <thead><tr><th>TIPO PROCESO</th><th>PROVEEDOR</th><th className="hc-nombre">DESCRIPCION</th><th>CONSUMO</th><th>PRECIO</th><th>TOTAL</th><th className="no-imprimir"></th></tr></thead>
            <tbody>
              {h.procesos.map((f, i) => (
                <tr key={i}>
                  <td>{f.clave ? <strong>{f.tipo.replace('/', '/\u200b')}</strong> : texto('procesos', i, 'tipo', 'Proceso', 80)}</td>
                  <td>{texto('procesos', i, 'proveedor', 'Proveedor', 80)}</td>
                  <td>{parrafo('procesos', i, 'Descripción')}{f.nota && <div className="nota no-imprimir">{f.nota}</div>}</td>
                  {cierre('procesos', i, f, f.tipo || 'el proceso')}
                </tr>
              ))}
              {agregar('procesos', 'proceso')}
            </tbody>
            <tfoot><tr><td colSpan={5}>TOTAL PROCESOS</td><td>{enPesos(t.procesos)}</td><td className="no-imprimir"></td></tr></tfoot>
          </table>
        </div>

        <div className="formato-total">
          <div><span>Costo total por prenda{t.faltan > 0 || h.minutoIncompleto ? ' (faltan datos)' : ''}</span><strong>{enPesos(t.prenda)}</strong></div>
          {t.orden !== null && <div><span>Costo de las {h.unidades} prendas</span><strong>{enPesos(t.orden)}</strong></div>}
        </div>
      </article>

      <div className="no-imprimir hc-pie">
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
