'use client';

import { useActionState, useEffect, useState } from 'react';

/**
 * Formulario para registrar un movimiento de tela sin QR (muestra, reposición, devolución, ajuste,
 * salida a corte o entrada). tipos: [{ valor, texto, pideOp, pideMotivo }] (solo los que el perfil puede usar).
 */
export default function MovimientoTelaForm({ accion, telas, tipos, vePrecios, ultimoPrecio }) {
  const [estado, accionForm, enviando] = useActionState(accion, null);
  const [abierto, setAbierto] = useState(false);
  const [tipo, setTipo] = useState(tipos[0]?.valor ?? '');
  const valores = estado?.valores ?? {};
  const errores = estado?.errores ?? {};
  const actual = tipos.find((t) => t.valor === tipo) ?? tipos[0];
  // Al guardar bien, el formulario se limpia: el tipo vuelve al primero (igual que el campo en pantalla).
  useEffect(() => {
    if (estado?.ok) setTipo(tipos[0]?.valor ?? '');
    else if (estado?.valores?.tipo) setTipo(estado.valores.tipo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estado]);
  if (!tipos.length) return null;

  if (!abierto) {
    return (
      <div style={{ margin: '.6rem 0' }}>
        <button type="button" className="secundario pequeno" onClick={() => setAbierto(true)}>+ Registrar movimiento</button>
        {estado?.ok && <span className="nota texto-ok" style={{ marginLeft: '.6rem' }}>{estado.mensaje}</span>}
      </div>
    );
  }

  return (
    <div className="tarjeta" style={{ marginTop: '.6rem' }}>
      <h3 style={{ marginTop: 0 }}>Registrar movimiento</h3>
      {estado?.ok && <div className="alerta ok">{estado.mensaje}. Puedes registrar otro.</div>}
      {errores.general && <div className="alerta error">{errores.general}</div>}
      <form action={accionForm}>
        <div className="rejilla">
          <div className="campo">
            <label htmlFor="mv-tela">Tela *</label>
            {/* key: si la app rechaza el movimiento, React devolvería la lista a la primera opción; así queda la escogida. */}
            <select id="mv-tela" name="telaId" key={valores.telaId ?? ''} defaultValue={valores.telaId ?? telas[0]?.id} required>
              {telas.map((t) => (
                <option key={t.id} value={t.id}>{t.texto}</option>
              ))}
            </select>
          </div>
          <div className="campo">
            <label htmlFor="mv-tipo">Movimiento *</label>
            <select id="mv-tipo" name="tipo" key={`${tipo}-${estado ? 1 : 0}`} defaultValue={tipo} onChange={(e) => setTipo(e.target.value)}>
              {tipos.map((t) => (
                <option key={t.valor} value={t.valor}>{t.texto}</option>
              ))}
            </select>
            {errores.tipo && <div className="error-campo">{errores.tipo}</div>}
          </div>
          {tipo === 'AJUSTE' && (
            <div className="campo">
              <label htmlFor="mv-sentido">Ajuste *</label>
              <select id="mv-sentido" name="sentido" key={valores.sentido ?? ''} defaultValue={valores.sentido ?? 'restar'}>
                <option value="sumar">Suma metros (hay más de lo que dice)</option>
                <option value="restar">Resta metros (hay menos de lo que dice)</option>
              </select>
              {errores.sentido && <div className="error-campo">{errores.sentido}</div>}
            </div>
          )}
          <div className="campo">
            <label htmlFor="mv-metros">Metros *</label>
            <input id="mv-metros" name="metros" inputMode="decimal" defaultValue={valores.metros ?? ''} placeholder="Ej.: 12,5" required />
            {errores.metros && <div className="error-campo">{errores.metros}</div>}
          </div>
          <div className="campo">
            <label htmlFor="mv-fecha">Fecha <span className="opcional">(hoy si la dejas vacía)</span></label>
            <input id="mv-fecha" name="fecha" type="date" defaultValue={valores.fecha ?? ''} />
            {errores.fecha && <div className="error-campo">{errores.fecha}</div>}
          </div>
          {tipo !== 'ENTRADA' && tipo !== 'DEVOLUCION' && tipo !== 'AJUSTE' && (
            <div className="campo">
              <label htmlFor="mv-op">OP {actual?.pideOp ? '*' : <span className="opcional">(opcional)</span>}</label>
              <input id="mv-op" name="op" defaultValue={valores.op ?? ''} placeholder="Ej.: 11903" required={actual?.pideOp} />
              {errores.op && <div className="error-campo">{errores.op}</div>}
            </div>
          )}
          {tipo === 'ENTRADA' && (
            <>
              <div className="campo">
                <label htmlFor="mv-rollos">N° de rollos <span className="opcional">(opcional)</span></label>
                <input id="mv-rollos" name="rollos" type="number" min="1" defaultValue={valores.rollos ?? ''} />
              </div>
              <div className="campo">
                <label htmlFor="mv-mxr">Metros por rollo <span className="opcional">(ej. 50/48,5/62)</span></label>
                <input id="mv-mxr" name="metrosPorRollo" defaultValue={valores.metrosPorRollo ?? ''} />
              </div>
              <div className="campo">
                <label htmlFor="mv-ubic">Ubicación <span className="opcional">(ej. G3)</span></label>
                <input id="mv-ubic" name="ubicacion" defaultValue={valores.ubicacion ?? ''} style={{ textTransform: 'uppercase' }} />
              </div>
            </>
          )}
          {vePrecios && (tipo === 'ENTRADA' || tipo === 'AJUSTE') && (
            <div className="campo">
              <label htmlFor="mv-precio">Precio por metro <span className="opcional">(si lo dejas vacío, el último)</span></label>
              <input id="mv-precio" name="precioMetro" inputMode="decimal"
                defaultValue={valores.precioMetro ?? (ultimoPrecio ? String(ultimoPrecio).replace('.', ',') : '')} />
              {errores.precioMetro && <div className="error-campo">{errores.precioMetro}</div>}
            </div>
          )}
          {vePrecios && tipo === 'ENTRADA' && (
            <div className="campo">
              <label htmlFor="mv-factura">Factura <span className="opcional">(opcional)</span></label>
              <input id="mv-factura" name="factura" defaultValue={valores.factura ?? ''} />
            </div>
          )}
          <div className="campo" style={{ gridColumn: '1 / -1' }}>
            <label htmlFor="mv-motivo">
              {actual?.pideMotivo ? 'Motivo *' : <>Observación <span className="opcional">(opcional)</span></>}
            </label>
            <input id="mv-motivo" name="motivo" defaultValue={valores.motivo ?? ''} maxLength={300} required={actual?.pideMotivo} />
            {errores.motivo && <div className="error-campo">{errores.motivo}</div>}
          </div>
        </div>
        <div style={{ display: 'flex', gap: '.5rem' }}>
          <button type="submit" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar movimiento'}</button>
          <button type="button" className="secundario" onClick={() => setAbierto(false)}>Cerrar</button>
        </div>
      </form>
    </div>
  );
}
