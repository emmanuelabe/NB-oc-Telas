'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { formatoNumero, MOTIVOS_DEVOLUCION, ESTADOS_ORDEN, ESTADOS_RECEPCION_CON_PROBLEMA } from '@/lib/formato';
import { TOLERANCIA, evaluarTolerancia, redondear, armarJustificacionDevolucion } from '@/lib/reglas';

let siguienteClave = 0;
const nuevoRollo = (enfocar = false) => ({ clave: ++siguienteClave, metros: '', enfocar });
const PORCENTAJE = `±${TOLERANCIA * 100}%`;

/** Muestra cuánto falta o sobra frente a lo pedido. */
function Comparacion({ pedido, llegado }) {
  const diferencia = redondear(llegado - pedido);
  if (diferencia === 0) return <span className="comparacion completo">Completo</span>;
  if (diferencia < 0) return <span className="comparacion falta">Faltan {formatoNumero(-diferencia)} m</span>;
  return <span className="comparacion sobra">Sobran {formatoNumero(diferencia)} m</span>;
}

/**
 * Calcula el estado de una tela a partir de lo digitado:
 * - Sin rollos: no se puede aceptar (motivo sugerido: no llegó).
 * - Fuera de tolerancia: se devuelve obligatoriamente.
 * - Dentro de tolerancia: se acepta por defecto (se puede devolver por otra razón).
 */
function estadoTela(tela, linea) {
  const rollosValidos = linea.rollos.filter((r) => String(r.metros).trim() !== '');
  const llegado = redondear(rollosValidos.reduce((s, r) => s + (Number(r.metros) || 0), 0));
  const hayRollos = rollosValidos.length > 0;
  const { minimo, maximo, dentro } = evaluarTolerancia(tela.metrajePedido, llegado);
  const fuera = hayRollos && !dentro;
  const puedeAceptar = hayRollos && dentro;

  let resultado = linea.resultado;
  if (fuera) resultado = 'DEVUELTA';
  else if (!resultado) resultado = puedeAceptar ? 'ACEPTADA' : '';
  else if (resultado === 'ACEPTADA' && !puedeAceptar) resultado = '';

  const motivoSugerido = fuera ? 'FUERA_TOLERANCIA' : !hayRollos ? 'NO_LLEGO' : '';
  const motivo = resultado === 'DEVUELTA' ? linea.motivoDevolucion || motivoSugerido : '';

  return { rollosValidos, llegado, hayRollos, minimo, maximo, dentro, fuera, puedeAceptar, resultado, motivo };
}

export default function RecepcionForm({ pedido, hoy, guardar, qrs = {} }) {
  const router = useRouter();
  const [enviando, iniciarTransicion] = useTransition();
  const [estadoOrden, setEstadoOrden] = useState('');
  const [justificacionEstado, setJustificacionEstado] = useState('');
  const [errores, setErrores] = useState([]);
  // Fotos de cómo llegó cada tela: { [ordenDetalleId]: { archivo, vista } }
  const [fotosLlegada, setFotosLlegada] = useState({});
  const cambiarFotoLlegada = (id, archivo) =>
    setFotosLlegada((f) => {
      if (f[id]?.vista) URL.revokeObjectURL(f[id].vista);
      const copia = { ...f };
      if (archivo) copia[id] = { archivo, vista: URL.createObjectURL(archivo) };
      else delete copia[id];
      return copia;
    });
  const alertaRef = useRef(null);
  const [lineas, setLineas] = useState(() =>
    pedido.detalles.map((d) => ({
      ordenDetalleId: d.id,
      rollos: [nuevoRollo()],
      resultado: '',
      motivoDevolucion: '',
      detalleDevolucion: '',
    })),
  );

  useEffect(() => {
    if (errores.length) alertaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [errores]);

  const actualizarLinea = (i, cambios) => setLineas((ls) => ls.map((l, j) => (j === i ? { ...l, ...cambios } : l)));

  const actualizarRollo = (i, clave, metros) =>
    setLineas((ls) =>
      ls.map((l, j) => (j === i ? { ...l, rollos: l.rollos.map((r) => (r.clave === clave ? { ...r, metros } : r)) } : l)),
    );

  const agregarRollo = (i, enfocar = true) =>
    setLineas((ls) => ls.map((l, j) => (j === i ? { ...l, rollos: [...l.rollos, nuevoRollo(enfocar)] } : l)));

  const quitarRollo = (i, clave) =>
    setLineas((ls) => ls.map((l, j) => (j === i ? { ...l, rollos: l.rollos.filter((r) => r.clave !== clave) } : l)));

  const estados = pedido.detalles.map((tela, i) => estadoTela(tela, lineas[i]));
  const totalLlegado = redondear(estados.reduce((s, e) => s + e.llegado, 0));
  // Todo cuadra = todas las telas aceptadas (solo se pueden aceptar si están dentro de la tolerancia).
  const todoDecidido = estados.every((e) => e.resultado);
  const todoBien = todoDecidido && estados.every((e) => e.resultado === 'ACEPTADA');
  // Unas telas aceptadas y otras devueltas: se puede recibir parcialmente (se sugiere por defecto).
  const esParcial = todoDecidido && estados.some((e) => e.resultado === 'ACEPTADA') && estados.some((e) => e.resultado === 'DEVUELTA');
  const opcionesEstado = ESTADOS_RECEPCION_CON_PROBLEMA.filter((e) => e !== 'RECIBIDA_PARCIAL' || esParcial);
  const estadoElegido = opcionesEstado.includes(estadoOrden) ? estadoOrden : esParcial ? 'RECIBIDA_PARCIAL' : '';
  // Al devolver (todo o parte), la justificación se arma con las razones escritas en cada tela.
  const justificacionAutomatica = estadoElegido === 'DEVUELTA' || estadoElegido === 'RECIBIDA_PARCIAL';
  const vistaJustificacion = armarJustificacionDevolucion(
    pedido.detalles
      .map((tela, i) => ({ tela, i }))
      .filter(({ i }) => estados[i].resultado === 'DEVUELTA')
      .map(({ tela, i }) => ({ referencia: tela.referencia, motivo: estados[i].motivo, razones: lineas[i].detalleDevolucion })),
    justificacionEstado,
  );

  function enviar(evento) {
    evento.preventDefault();
    setErrores([]);
    if (!window.confirm('¿Guardar la verificación? Después no se podrá modificar.')) return;

    const datos = {
      estadoOrden: todoBien ? null : estadoElegido || null,
      justificacionEstado: todoBien ? '' : justificacionEstado,
      lineas: lineas.map((l, i) => ({
        ordenDetalleId: l.ordenDetalleId,
        resultado: estados[i].resultado,
        motivoDevolucion: estados[i].resultado === 'DEVUELTA' ? estados[i].motivo || null : null,
        detalleDevolucion: estados[i].resultado === 'DEVUELTA' ? l.detalleDevolucion : '',
        rollos: estados[i].rollosValidos.map((r) => r.metros),
      })),
    };

    const formData = new FormData();
    formData.append('datos', JSON.stringify(datos));
    for (const [id, foto] of Object.entries(fotosLlegada)) formData.append(`foto_${id}`, foto.archivo);

    iniciarTransicion(async () => {
      const respuesta = await guardar(formData);
      if (respuesta?.ok) {
        // Si quedaron rollos recibidos, se pregunta si se quieren imprimir sus QR.
        const final = todoBien ? 'RECIBIDA' : estadoElegido;
        const hayRollos =
          final !== 'DEVUELTA' && estados.some((e) => e.resultado === 'ACEPTADA' && e.rollosValidos.length > 0);
        router.push(
          hayRollos
            ? `/recepcion/etiquetas/${pedido.id}?verificada=1`
            : `/recepcion?verificada=${encodeURIComponent(pedido.numero)}`,
        );
        router.refresh();
      } else {
        setErrores(respuesta?.errores ?? ['Ocurrió un error inesperado']);
      }
    });
  }

  return (
    <form onSubmit={enviar}>
      {errores.length > 0 && (
        <div className="alerta error" ref={alertaRef}>
          <strong>Revisa lo siguiente:</strong>
          <ul>{errores.map((e, i) => <li key={i}>{e}</li>)}</ul>
        </div>
      )}

      <div className="tarjeta">
        <h2 className="paso"><span>1</span> Datos de la llegada</h2>
        <div className="rejilla">
        <div>
          <label>Proveedor</label>
          <div>{pedido.proveedor}</div>
        </div>
        <div>
          <label>Fecha de llegada</label>
          <div><strong>Hoy, {hoy}</strong></div>
          <div className="nota">Se registra sola con la fecha y hora en que guardes.</div>
        </div>
        {pedido.observaciones && (
          <div style={{ gridColumn: '1 / -1' }}>
            <label>Observaciones de la orden</label>
            <div style={{ whiteSpace: 'pre-wrap' }}>{pedido.observaciones}</div>
          </div>
        )}
        </div>
      </div>

      <h2 className="paso"><span>2</span> Registra los rollos de cada tela</h2>
      <p className="ayuda">
        Escribe los metros de cada rollo (presiona <strong>Enter</strong> para pasar al siguiente). El sistema suma solo y te dice
        si está dentro de la tolerancia. Luego marca si la tela se acepta o se devuelve.
      </p>

      {pedido.detalles.map((tela, i) => {
        const linea = lineas[i];
        const estado = estados[i];
        return (
          <div className={`tarjeta ${estado.fuera ? 'borde-error' : ''}`} key={tela.id}>
            <div className="recepcion-tela">
              {tela.fotoUrl ? <img src={tela.fotoUrl} alt={tela.nombre} /> : <div className="sin-foto">Sin foto</div>}
              <div style={{ flex: 1 }}>
                <h2 style={{ marginBottom: '.25rem' }}>Tela {i + 1}: {tela.referencia}</h2>
                {(tela.composicion || tela.ancho) && (
                  <div className="nota" style={{ marginBottom: '.3rem' }}>
                    {[tela.composicion && `Composición: ${tela.composicion}`, tela.ancho && `Ancho: ${formatoNumero(tela.ancho)} m`]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}
                <div className="resumen-metros">
                  <span>Pedido: <strong>{formatoNumero(tela.metrajePedido)} m</strong></span>
                  <span>Llegado: <strong>{formatoNumero(estado.llegado)} m</strong> en {estado.rollosValidos.length} rollo(s)</span>
                  <Comparacion pedido={tela.metrajePedido} llegado={estado.llegado} />
                </div>
                <div className="nota" style={{ marginTop: '.3rem' }}>
                  Aceptable ({PORCENTAJE}): entre {formatoNumero(estado.minimo)} y {formatoNumero(estado.maximo)} m
                  {estado.hayRollos &&
                    (estado.dentro ? (
                      <span className="comparacion completo" style={{ marginLeft: '.5rem' }}>Dentro de tolerancia</span>
                    ) : (
                      <span className="comparacion falta" style={{ marginLeft: '.5rem' }}>Fuera de tolerancia: se debe devolver</span>
                    ))}
                </div>
              </div>
              {qrs[tela.id] && (
                <div className="qr-verificacion">
                  <div
                    className="qr-mini qr-ampliable"
                    data-titulo={`QR de ${tela.referencia} · ${pedido.numero}`}
                    title="Toca para ver el QR en grande"
                    dangerouslySetInnerHTML={{ __html: qrs[tela.id] }}
                  />
                  <span className="nota">Toca para ampliar</span>
                </div>
              )}
            </div>

            <div className="rollos">
              {linea.rollos.map((rollo, k) => (
                <div className="rollo" key={rollo.clave}>
                  <label htmlFor={`rollo-${tela.id}-${rollo.clave}`}>Rollo {k + 1}</label>
                  <div style={{ display: 'flex', gap: '.35rem' }}>
                    <input
                      id={`rollo-${tela.id}-${rollo.clave}`}
                      type="number"
                      min="0.01"
                      step="0.01"
                      inputMode="decimal"
                      placeholder="metros"
                      value={rollo.metros}
                      autoFocus={rollo.enfocar}
                      onChange={(e) => actualizarRollo(i, rollo.clave, e.target.value)}
                      onKeyDown={(e) => {
                        // Enter en el último rollo agrega uno nuevo (agiliza la digitación).
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          if (k === linea.rollos.length - 1) agregarRollo(i);
                        }
                      }}
                    />
                    <button type="button" className="peligro pequeno" title="Quitar rollo" onClick={() => quitarRollo(i, rollo.clave)}>
                      ✕
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <button type="button" className="secundario pequeno" onClick={() => agregarRollo(i)}>+ Agregar rollo</button>
            <span className="nota" style={{ marginLeft: '.75rem' }}>Tip: presiona Enter en el último rollo para agregar otro.</span>

            <div className="campo" style={{ marginTop: '1rem' }}>
              <label>Resultado *</label>
              <div className="opciones">
                <label className={`opcion ${estado.resultado === 'ACEPTADA' ? 'activa ACEPTADA' : ''} ${!estado.puedeAceptar ? 'deshabilitada' : ''}`}>
                  <input type="radio" name={`resultado-${tela.id}`} value="ACEPTADA" checked={estado.resultado === 'ACEPTADA'}
                    disabled={!estado.puedeAceptar} onChange={() => actualizarLinea(i, { resultado: 'ACEPTADA' })} />
                  Se acepta
                </label>
                <label className={`opcion ${estado.resultado === 'DEVUELTA' ? 'activa DEVUELTA' : ''}`}>
                  <input type="radio" name={`resultado-${tela.id}`} value="DEVUELTA" checked={estado.resultado === 'DEVUELTA'}
                    onChange={() => actualizarLinea(i, { resultado: 'DEVUELTA' })} />
                  Se devuelve
                </label>
              </div>
            </div>

            <div className="campo foto-llegada">
              <label htmlFor={`foto-llegada-${tela.id}`}>Foto de la tela que llegó (opcional)</label>
              <div className="foto-llegada-fila">
                {fotosLlegada[tela.id] && <img src={fotosLlegada[tela.id].vista} alt="Foto de llegada" />}
                <div>
                  <input
                    id={`foto-llegada-${tela.id}`}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => cambiarFotoLlegada(tela.id, e.target.files?.[0])}
                  />
                  <div className="nota">Sirve como evidencia de cómo llegó, sobre todo si se devuelve.</div>
                  {fotosLlegada[tela.id] && (
                    <button type="button" className="secundario pequeno" style={{ marginTop: '.35rem' }}
                      onClick={() => { cambiarFotoLlegada(tela.id, null); document.getElementById(`foto-llegada-${tela.id}`).value = ''; }}>
                      Quitar foto
                    </button>
                  )}
                </div>
              </div>
            </div>

            {estado.resultado === 'DEVUELTA' && (
              <div className="devolucion">
                <h3>Devolución</h3>
                <div className="rejilla">
                  <div className="campo">
                    <label htmlFor={`motivo-${tela.id}`}>Motivo *</label>
                    <select id={`motivo-${tela.id}`} value={estado.motivo}
                      onChange={(e) => actualizarLinea(i, { motivoDevolucion: e.target.value })} required>
                      <option value="">Selecciona…</option>
                      {Object.entries(MOTIVOS_DEVOLUCION).map(([valor, texto]) => (
                        <option key={valor} value={valor}>{texto}</option>
                      ))}
                    </select>
                  </div>
                  <div className="campo">
                    <label htmlFor={`razones-${tela.id}`}>Razones {estado.motivo === 'OTRO' ? '*' : ''}</label>
                    <textarea id={`razones-${tela.id}`} rows={2} maxLength={500} value={linea.detalleDevolucion}
                      placeholder="Ej.: manchas en 2 rollos, tono más claro que la muestra…"
                      onChange={(e) => actualizarLinea(i, { detalleDevolucion: e.target.value })}
                      required={estado.motivo === 'OTRO'} />
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })}

      <div className="tarjeta">
        <h2 className="paso"><span>3</span> Revisa y guarda</h2>
        <div className="resumen-metros" style={{ fontSize: '1.05rem', marginBottom: '1rem' }}>
          <span>Total pedido: <strong>{formatoNumero(pedido.totalPedido)} m</strong></span>
          <span>Total llegado: <strong>{formatoNumero(totalLlegado)} m</strong></span>
          <Comparacion pedido={pedido.totalPedido} llegado={totalLlegado} />
        </div>
        {!todoDecidido ? (
          <div className="alerta aviso">Completa los rollos y el resultado de todas las telas para definir el estado del pedido.</div>
        ) : todoBien ? (
          <div className="alerta ok">
            <strong>Todo cuadra.</strong> Todas las telas están dentro de la tolerancia y aceptadas: el pedido quedará como{' '}
            <strong>Recibida</strong> automáticamente.
          </div>
        ) : (
          <div className="devolucion" style={{ marginBottom: '1rem' }}>
            <h3>Hay telas que no cuadran</h3>
            <p className="nota" style={{ marginTop: 0 }}>
              Para guardar debes escoger qué pasa con el pedido.
              {esParcial && <> Si se quedan las telas aceptadas y se devuelven las demás, usa <strong>Recibida parcialmente</strong>.</>}{' '}
              Usa <strong>Pendiente por verificación</strong> si llegó mal pero aún no se ha decidido qué hacer.
            </p>
            <div className="rejilla">
              <div className="campo">
                <label htmlFor="estadoOrden">Estado del pedido *</label>
                <select id="estadoOrden" value={estadoElegido} onChange={(e) => setEstadoOrden(e.target.value)} required>
                  <option value="">Selecciona…</option>
                  {opcionesEstado.map((valor) => (
                    <option key={valor} value={valor}>{ESTADOS_ORDEN[valor]}</option>
                  ))}
                </select>
                {(estadoElegido === 'DEVUELTA' || estadoElegido === 'RECIBIDA_PARCIAL') && (
                  <div className="nota">{ESTADOS_ORDEN[estadoElegido]} es permanente: no se podrá cambiar después.</div>
                )}
                {estadoElegido === 'RECIBIDA_PARCIAL' && (
                  <div className="nota">Solo se pagará lo de las telas aceptadas.</div>
                )}
              </div>
              <div className="campo" style={{ gridColumn: 'span 2' }}>
                {justificacionAutomatica && (
                  <div className="justificacion-destacada compacta" style={{ marginTop: 0, marginBottom: '.6rem' }}>
                    <strong>Justificación (se arma con las razones de cada tela):</strong>
                    <div>{vistaJustificacion || 'Escribe las razones en el recuadro "Devolución" de cada tela.'}</div>
                  </div>
                )}
                <label htmlFor="justificacionEstado">
                  {justificacionAutomatica ? 'Comentario adicional (opcional)' : 'Justificación (opcional)'}
                </label>
                <textarea
                  id="justificacionEstado"
                  rows={2}
                  maxLength={1000}
                  value={justificacionEstado}
                  onChange={(e) => setJustificacionEstado(e.target.value)}
                  placeholder={
                    justificacionAutomatica
                      ? 'Solo si quieres agregar algo más, ej.: el proveedor repone la tela la próxima semana.'
                      : 'Ej.: llegó mal y se está consultando con el proveedor.'
                  }
                />
              </div>
            </div>
          </div>
        )}
        <button type="submit" className="grande" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar verificación'}</button>
      </div>
    </form>
  );
}
