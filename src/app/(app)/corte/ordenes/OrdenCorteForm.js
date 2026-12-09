'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { formatoNumero } from '@/lib/formato';
import {
  TALLAS_CORTE,
  NUM_TRAZOS,
  totalColor,
  totalesPorTalla,
  metrosExtendidos,
  sobranteFaltante,
  resumenTendido,
  textoDiferencia,
} from '@/lib/corte';

const aTexto = (v) => (v === null || v === undefined ? '' : String(v));
const colorVacio = () => ({ color: '', tallas: {}, observacion: '' });
const tendidoVacio = () => ({ tela: '', color: '', metros: '', capas: Array(NUM_TRAZOS).fill(''), retazo: '', sesgo: '' });

/** Estado inicial del formulario (vacío o a partir de una orden guardada). */
function estadoInicial(inicial, hoy) {
  return {
    fecha: inicial?.fecha ?? hoy,
    referencia: inicial?.referencia ?? '',
    op: inicial?.op ?? '',
    tela: inicial?.tela ?? '',
    descripcion: inicial?.descripcion ?? '',
    observaciones: inicial?.observaciones ?? '',
    lotesDiferentes: inicial?.lotesDiferentes ?? false,
    autorizadoPor: inicial?.autorizadoPor ?? '',
    cortadorIds: (inicial?.cortadores ?? []).map((c) => c.id),
    colores: inicial?.colores?.length
      ? inicial.colores.map((c) => ({
          color: c.color,
          observacion: c.observacion ?? '',
          tallas: Object.fromEntries(TALLAS_CORTE.map((t) => [t, aTexto(c.tallas?.[t])])),
        }))
      : [colorVacio()],
    trazos: Array.from({ length: NUM_TRAZOS }, (_, i) => ({
      largo: aTexto(inicial?.trazos?.[i]?.largo),
      espigas: inicial?.trazos?.[i]?.espigas ?? '',
    })),
    tendidos: inicial?.tendidos?.length
      ? inicial.tendidos.map((t) => ({
          tela: t.tela,
          color: t.color ?? '',
          metros: aTexto(t.metros),
          capas: Array.from({ length: NUM_TRAZOS }, (_, i) => aTexto(t.capas?.[i])),
          retazo: aTexto(t.retazo),
          sesgo: aTexto(t.sesgo),
        }))
      : [tendidoVacio()],
  };
}

/**
 * Formulario de la orden de corte, organizado como la hoja de papel:
 * 1) encabezado, 2) prendas por color y talla, 3) trazos, 4) tendido de cada tela.
 * Los totales, metros extendidos y sobrantes/faltantes se calculan solos.
 */
export default function OrdenCorteForm({ inicial = null, hoy, opciones, guardar, textoBoton = 'Guardar orden de corte' }) {
  const router = useRouter();
  const [enviando, iniciar] = useTransition();
  const [errores, setErrores] = useState([]);
  const [d, setD] = useState(() => estadoInicial(inicial, hoy));

  const cambiar = (campo, valor) => setD((x) => ({ ...x, [campo]: valor }));
  const cambiarFila = (lista, i, cambios) =>
    setD((x) => ({ ...x, [lista]: x[lista].map((f, j) => (j === i ? { ...f, ...cambios } : f)) }));
  const quitarFila = (lista, i) => setD((x) => ({ ...x, [lista]: x[lista].filter((_, j) => j !== i) }));

  const totales = totalesPorTalla(d.colores);
  const resumen = resumenTendido(d.tendidos, d.trazos);
  // Solo se muestran las columnas de trazos que se usan (y una más para agregar otro trazo).
  const trazosUsados = Math.max(
    ...d.trazos.map((t, i) => (t.largo || t.espigas ? i + 1 : 0)),
    ...d.tendidos.map((t) => Math.max(0, ...t.capas.map((c, i) => (c ? i + 1 : 0)))),
  );
  const [verTrazos, setVerTrazos] = useState(() => Math.max(3, trazosUsados));
  const columnas = Math.min(NUM_TRAZOS, Math.max(verTrazos, trazosUsados));

  function enviar(e) {
    e.preventDefault();
    setErrores([]);
    const formData = new FormData();
    formData.append('datos', JSON.stringify({ ...d, cortadorIds: d.cortadorIds.filter(Boolean) }));
    iniciar(async () => {
      const r = await guardar(formData);
      if (r?.ok) router.push(`/corte/ordenes/${r.id}`);
      else {
        setErrores(r?.errores ?? ['Ocurrió un error inesperado']);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
  }

  return (
    <form onSubmit={enviar} className="hoja-corte">
      {errores.length > 0 && (
        <div className="alerta error">
          <strong>Revisa lo siguiente:</strong>
          <ul>{errores.map((e, i) => <li key={i}>{e}</li>)}</ul>
        </div>
      )}

      <datalist id="telas-catalogo">
        {opciones.telas.map((t) => <option key={t} value={t} />)}
      </datalist>
      <datalist id="colores-catalogo">
        {opciones.colores.map((c) => <option key={c} value={c} />)}
      </datalist>

      {/* 1. Encabezado */}
      <div className="tarjeta">
        <h2 className="paso"><span>1</span> Datos de la orden</h2>
        <div className="rejilla">
          <div className="campo">
            <label htmlFor="fecha">Fecha *</label>
            <input id="fecha" type="date" value={d.fecha} onChange={(e) => cambiar('fecha', e.target.value)} required />
          </div>
          <div className="campo">
            <label htmlFor="referencia">Referencia *</label>
            <input id="referencia" value={d.referencia} maxLength={40} required placeholder="Ej.: 2534"
              onChange={(e) => cambiar('referencia', e.target.value)} />
          </div>
          <div className="campo">
            <label htmlFor="op">OP (orden de producción) *</label>
            <input id="op" value={d.op} maxLength={40} required placeholder="Ej.: 11954" onChange={(e) => cambiar('op', e.target.value)} />
          </div>
          <div className="campo">
            <label htmlFor="tela">Tela</label>
            <input id="tela" value={d.tela} maxLength={200} list="telas-catalogo" placeholder="Ej.: Ostuello 0210, Chaday beige"
              onChange={(e) => cambiar('tela', e.target.value)} />
          </div>
          <div className="campo" style={{ gridColumn: 'span 2' }}>
            <label htmlFor="descripcion">Descripción</label>
            <input id="descripcion" value={d.descripcion} maxLength={300} placeholder="Ej.: Conjunto falda larga + crop top"
              onChange={(e) => cambiar('descripcion', e.target.value)} />
          </div>
        </div>
        <div className="cortadores-orden">
          <div className="campo" style={{ maxWidth: '12rem' }}>
            <label htmlFor="numCortadores">¿Cuántos cortadores?</label>
            <input
              id="numCortadores"
              type="number"
              min="0"
              max={Math.max(1, opciones.cortadores.length)}
              step="1"
              value={d.cortadorIds.length}
              onChange={(e) => {
                const n = Math.max(0, Math.min(Number(e.target.value) || 0, opciones.cortadores.length));
                // Se agregan o quitan listas, conservando los ya escogidos.
                cambiar('cortadorIds', Array.from({ length: n }, (_, k) => d.cortadorIds[k] ?? ''));
              }}
            />
            {opciones.cortadores.length === 0 && (
              <div className="nota">No hay cortadores activos. Regístralos en Corte → Cortadores.</div>
            )}
          </div>
          {d.cortadorIds.map((valor, k) => (
            <div className="campo" key={k}>
              <label htmlFor={`cortador-${k}`}>Cortador {k + 1} *</label>
              <select
                id={`cortador-${k}`}
                required
                value={valor}
                onChange={(e) => cambiar('cortadorIds', d.cortadorIds.map((x, j) => (j === k ? Number(e.target.value) || '' : x)))}
              >
                <option value="">Selecciona…</option>
                {opciones.cortadores
                  // No se puede escoger el mismo cortador dos veces.
                  .filter((c) => c.id === valor || !d.cortadorIds.includes(c.id))
                  .map((c) => (
                    <option key={c.id} value={c.id}>{c.nombre} · {c.cargo}</option>
                  ))}
              </select>
            </div>
          ))}
        </div>
        <div className="nota-hoja">
          <strong>Nota:</strong> si los lotes de la tela son diferentes, pedir autorización para cortar.
          <label className="check-linea">
            <input type="checkbox" checked={d.lotesDiferentes} onChange={(e) => cambiar('lotesDiferentes', e.target.checked)} />
            Los lotes de la tela son diferentes
          </label>
          {d.lotesDiferentes && (
            <div className="campo" style={{ maxWidth: '22rem', marginTop: '.4rem' }}>
              <label htmlFor="autorizadoPor">Autorizado por (firma) *</label>
              <input id="autorizadoPor" value={d.autorizadoPor} maxLength={120} required placeholder="Nombre de quien autoriza"
                onChange={(e) => cambiar('autorizadoPor', e.target.value)} />
            </div>
          )}
        </div>
      </div>

      {/* 2. Prendas por color y talla */}
      <div className="tarjeta">
        <h2 className="paso"><span>2</span> Prendas a cortar por color y talla</h2>
        <div className="tabla-hoja">
          <table>
            <thead>
              <tr>
                <th>Color</th>
                {TALLAS_CORTE.map((t) => <th key={t} className="num">{t}</th>)}
                <th className="num">Total</th>
                <th>Observaciones</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {d.colores.map((c, i) => (
                <tr key={i}>
                  <td>
                    <input className="celda-texto" value={c.color} list="colores-catalogo" maxLength={80} placeholder="Color"
                      aria-label={`Color ${i + 1}`} onChange={(e) => cambiarFila('colores', i, { color: e.target.value })} />
                  </td>
                  {TALLAS_CORTE.map((t) => (
                    <td key={t}>
                      <input className="celda-num" type="number" min="0" step="1" inputMode="numeric" value={c.tallas[t] ?? ''}
                        aria-label={`Talla ${t} del color ${i + 1}`}
                        onChange={(e) => cambiarFila('colores', i, { tallas: { ...c.tallas, [t]: e.target.value } })} />
                    </td>
                  ))}
                  <td className="num"><strong>{formatoNumero(totalColor(c.tallas))}</strong></td>
                  <td>
                    <input className="celda-texto ancha" value={c.observacion} maxLength={300} aria-label={`Observaciones del color ${i + 1}`}
                      onChange={(e) => cambiarFila('colores', i, { observacion: e.target.value })} />
                  </td>
                  <td>
                    <button type="button" className="peligro pequeno" title="Quitar color" onClick={() => quitarFila('colores', i)}>✕</button>
                  </td>
                </tr>
              ))}
            </tbody>
            {d.colores.length > 1 && (
              <tfoot>
                <tr>
                  <th>Total</th>
                  {TALLAS_CORTE.map((t) => <th key={t} className="num">{totales.porTalla[t] || ''}</th>)}
                  <th className="num">{formatoNumero(totales.total)}</th>
                  <th colSpan={2}></th>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <button type="button" className="secundario pequeno" onClick={() => cambiar('colores', [...d.colores, colorVacio()])}>
          + Agregar color
        </button>
        <span className="nota" style={{ marginLeft: '.75rem' }}>Total de prendas: <strong>{formatoNumero(totales.total)}</strong></span>
      </div>

      {/* 3. Trazos */}
      <div className="tarjeta">
        <h2 className="paso"><span>3</span> Trazos</h2>
        <p className="nota" style={{ marginTop: 0 }}>
          Cada trazo es una columna &quot;CAPAS&quot; de la hoja. Escribe su <strong>largo en metros</strong> (fila TRAZO) y, si quieres,
          qué lleva en <strong>Espigas</strong> (ej. las tallas: S-M-L).
        </p>
        <div className="tabla-hoja">
          <table>
            <thead>
              <tr>
                <th></th>
                {Array.from({ length: columnas }, (_, k) => <th key={k} className="num">Trazo {k + 1}</th>)}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th>Espigas</th>
                {Array.from({ length: columnas }, (_, k) => (
                  <td key={k}>
                    <input className="celda-texto" value={d.trazos[k].espigas} maxLength={80} aria-label={`Espigas del trazo ${k + 1}`}
                      onChange={(e) => cambiarFila('trazos', k, { espigas: e.target.value })} />
                  </td>
                ))}
              </tr>
              <tr>
                <th>Trazo (m)</th>
                {Array.from({ length: columnas }, (_, k) => (
                  <td key={k}>
                    <input className="celda-num" type="number" min="0.01" step="0.01" inputMode="decimal" value={d.trazos[k].largo}
                      aria-label={`Largo del trazo ${k + 1} en metros`} placeholder="m"
                      onChange={(e) => cambiarFila('trazos', k, { largo: e.target.value })} />
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        {columnas < NUM_TRAZOS && (
          <button type="button" className="secundario pequeno" onClick={() => setVerTrazos(columnas + 1)}>+ Agregar trazo</button>
        )}
      </div>

      {/* 4. Tendido */}
      <div className="tarjeta">
        <h2 className="paso"><span>4</span> Tendido de la tela</h2>
        <p className="nota" style={{ marginTop: 0 }}>
          Una fila por cada tela (rollo o lote): los metros que hay y cuántas capas se tendieron en cada trazo.
          <strong> Metros extendidos</strong> = capas × largo del trazo. <strong>Sobrante/faltante</strong> = extendidos + retazo + sesgo − metros
          (negativo: sobró tela; positivo: faltó).
        </p>
        <div className="tabla-hoja">
          <table>
            <thead>
              <tr>
                <th>Tela</th>
                <th>Color</th>
                <th className="num">Metros</th>
                {Array.from({ length: columnas }, (_, k) => (
                  <th key={k} className="num">
                    Capas T{k + 1}
                    {d.trazos[k].largo && <div className="nota">{d.trazos[k].largo} m</div>}
                  </th>
                ))}
                <th className="num">Retazo</th>
                <th className="num">Sesgo</th>
                <th className="num">Total mts extendidos</th>
                <th className="num">Sobrantes / faltantes</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {d.tendidos.map((t, i) => {
                const dif = sobranteFaltante(t, d.trazos);
                return (
                  <tr key={i}>
                    <td>
                      <input className="celda-texto ancha" value={t.tela} list="telas-catalogo" maxLength={150} placeholder="Tela / lote"
                        aria-label={`Tela ${i + 1}`} onChange={(e) => cambiarFila('tendidos', i, { tela: e.target.value })} />
                    </td>
                    <td>
                      <input className="celda-texto" value={t.color} list="colores-catalogo" maxLength={80} aria-label={`Color de la tela ${i + 1}`}
                        onChange={(e) => cambiarFila('tendidos', i, { color: e.target.value })} />
                    </td>
                    <td>
                      <input className="celda-num ancha" type="number" min="0" step="0.01" inputMode="decimal" value={t.metros}
                        aria-label={`Metros de la tela ${i + 1}`} onChange={(e) => cambiarFila('tendidos', i, { metros: e.target.value })} />
                    </td>
                    {Array.from({ length: columnas }, (_, k) => (
                      <td key={k}>
                        <input className="celda-num" type="number" min="0" step="1" inputMode="numeric" value={t.capas[k]}
                          aria-label={`Capas en el trazo ${k + 1} de la tela ${i + 1}`}
                          onChange={(e) => cambiarFila('tendidos', i, { capas: t.capas.map((c, j) => (j === k ? e.target.value : c)) })} />
                      </td>
                    ))}
                    <td>
                      <input className="celda-num" type="number" min="0" step="0.01" inputMode="decimal" value={t.retazo}
                        aria-label={`Retazo de la tela ${i + 1}`} onChange={(e) => cambiarFila('tendidos', i, { retazo: e.target.value })} />
                    </td>
                    <td>
                      <input className="celda-num" type="number" min="0" step="0.01" inputMode="decimal" value={t.sesgo}
                        aria-label={`Sesgo de la tela ${i + 1}`} onChange={(e) => cambiarFila('tendidos', i, { sesgo: e.target.value })} />
                    </td>
                    <td className="num"><strong>{formatoNumero(metrosExtendidos(t.capas, d.trazos))}</strong></td>
                    <td className={`num ${dif > 0 ? 'texto-error' : ''}`}>
                      {dif === null ? '—' : <strong>{formatoNumero(dif)}</strong>}
                      {dif !== null && <div className="nota">{textoDiferencia(dif, formatoNumero)}</div>}
                    </td>
                    <td>
                      <button type="button" className="peligro pequeno" title="Quitar tela" onClick={() => quitarFila('tendidos', i)}>✕</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {d.tendidos.length > 1 && (
              <tfoot>
                <tr>
                  <th colSpan={2}>Total</th>
                  <th className="num">{formatoNumero(resumen.metros)}</th>
                  <th colSpan={columnas}></th>
                  <th className="num">{formatoNumero(resumen.retazo)}</th>
                  <th className="num">{formatoNumero(resumen.sesgo)}</th>
                  <th className="num">{formatoNumero(resumen.extendidos)}</th>
                  <th className="num">{formatoNumero(resumen.diferencia)}</th>
                  <th></th>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <button type="button" className="secundario pequeno" onClick={() => cambiar('tendidos', [...d.tendidos, tendidoVacio()])}>
          + Agregar tela
        </button>
      </div>

      {/* 5. Observaciones y guardar */}
      <div className="tarjeta">
        <h2 className="paso"><span>5</span> Observaciones y guardar</h2>
        <div className="resumen-metros" style={{ marginBottom: '.8rem' }}>
          <span>Prendas: <strong>{formatoNumero(totales.total)}</strong></span>
          <span>Metros de tela: <strong>{formatoNumero(resumen.metros)}</strong></span>
          <span>Extendidos: <strong>{formatoNumero(resumen.extendidos)} m</strong></span>
          <span className={resumen.diferencia > 0 ? 'texto-error' : ''}>
            <strong>{textoDiferencia(resumen.diferencia, formatoNumero)}</strong>
          </span>
        </div>
        <div className="campo">
          <label htmlFor="observaciones">Observaciones</label>
          <textarea id="observaciones" rows={3} maxLength={2000} value={d.observaciones}
            placeholder="Ej.: quedan 4 rollos; sobró tela para 8,10 m…" onChange={(e) => cambiar('observaciones', e.target.value)} />
        </div>
        <button type="submit" className="grande" disabled={enviando}>{enviando ? 'Guardando…' : textoBoton}</button>
      </div>
    </form>
  );
}
