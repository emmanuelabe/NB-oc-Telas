'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  formatoNumero,
  MOTIVOS_DEVOLUCION,
  ESTADOS_ORDEN,
  ESTADOS_RECEPCION_CON_PROBLEMA,
  MOTIVOS_ROLLO,
  MOTIVO_TELA_DE_ROLLO,
  textoMotivoRollo,
} from '@/lib/formato';
import { TOLERANCIA, evaluarTolerancia, redondear, armarJustificacionDevolucion } from '@/lib/reglas';

let siguienteClave = 0;
const nuevoRollo = (enfocar = false) => ({ clave: ++siguienteClave, metros: '', devuelto: false, motivo: '', motivoOtro: '', enfocar });
const PORCENTAJE = `±${TOLERANCIA * 100}%`;

/** Muestra cuánto falta o sobra frente a lo pedido. */
function Comparacion({ pedido, llegado }) {
  const diferencia = redondear(llegado - pedido);
  if (diferencia === 0) return <span className="comparacion completo">Completo</span>;
  if (diferencia < 0) return <span className="comparacion falta">Faltan {formatoNumero(-diferencia)} m</span>;
  return <span className="comparacion sobra">Sobran {formatoNumero(diferencia)} m</span>;
}

/**
 * Calcula el estado de una tela a partir de lo digitado. Resultado:
 * - ACEPTADA: llegó completa (dentro de la tolerancia). Se sugiere sola.
 * - PARCIAL: se recibe parcialmente (se marcan los rollos que se devuelven, si hay, y se justifica).
 *   La tolerancia se mide con lo que se queda; solo se paga lo que se queda.
 * - DEVUELTA: se devuelve toda la tela.
 */
function estadoTela(tela, linea) {
  const rollosValidos = linea.rollos.filter((r) => String(r.metros).trim() !== '');
  const suma = (rs) => redondear(rs.reduce((s, r) => s + (Number(r.metros) || 0), 0));
  const llegado = suma(rollosValidos);
  const hayRollos = rollosValidos.length > 0;
  const completa = hayRollos && evaluarTolerancia(tela.metrajePedido, llegado).dentro;

  let resultado = linea.resultado;
  if (!resultado) resultado = completa ? 'ACEPTADA' : '';
  else if (resultado === 'ACEPTADA' && !completa) resultado = '';
  else if (resultado === 'PARCIAL' && !hayRollos) resultado = '';
  // Se marcaron para devolver TODOS los rollos: la tela queda "Se devuelve" sola, y la razón
  // es la de cada rollo. Si se desmarca alguno, vuelve a "Se recibe parcialmente".
  const marcarRollos = resultado === 'PARCIAL';
  const porRollos = marcarRollos && rollosValidos.every((r) => r.devuelto);
  if (porRollos) resultado = 'DEVUELTA';
  const recibidaParcial = resultado === 'PARCIAL';

  // Solo en "Se recibe parcialmente" cuentan los rollos marcados para devolver.
  const rollosDevueltos = recibidaParcial ? rollosValidos.filter((r) => r.devuelto) : [];
  const devuelto = suma(rollosDevueltos);
  const recibido = redondear(llegado - devuelto);
  const quedanRollos = rollosValidos.length > rollosDevueltos.length;
  const { minimo, maximo, dentro } = evaluarTolerancia(tela.metrajePedido, recibido);
  const sobra = hayRollos && recibido > maximo;
  const falta = hayRollos && recibido < minimo;
  const fuera = sobra || falta;

  const motivoSugerido = fuera ? 'FUERA_TOLERANCIA' : !hayRollos ? 'NO_LLEGO' : '';
  let motivo = resultado === 'DEVUELTA' ? linea.motivoDevolucion || motivoSugerido : '';
  let detalle = linea.detalleDevolucion;
  if (porRollos && !motivo) {
    // Se devolvieron todos los rollos: si ya tenían el mismo motivo, se sugiere para la tela.
    const motivos = [...new Set(rollosValidos.map((r) => MOTIVO_TELA_DE_ROLLO[r.motivo]).filter(Boolean))];
    if (motivos.length === 1) motivo = motivos[0];
  }

  return {
    rollosValidos, rollosDevueltos, llegado, devuelto, recibido, hayRollos, quedanRollos, minimo, maximo, dentro,
    sobra, falta, fuera, completa, resultado, motivo, detalle, recibidaParcial, marcarRollos, porRollos,
  };
}

/**
 * Al cambiar los rollos: si todo quedó correcto (dentro de la tolerancia y sin rollos marcados para
 * devolver) la tela vuelve sola a "Se acepta". Una elección manual de "Se devuelve" se respeta; y
 * después se puede escoger a mano cualquiera de las otras opciones.
 */
function autoAceptar(tela, linea) {
  if (linea.resultado === 'DEVUELTA') return linea;
  const validos = linea.rollos.filter((r) => String(r.metros).trim() !== '');
  const llegado = validos.reduce((s, r) => s + (Number(r.metros) || 0), 0);
  const correcto = validos.length > 0 && !validos.some((r) => r.devuelto) && evaluarTolerancia(tela.metrajePedido, llegado).dentro;
  return correcto ? { ...linea, resultado: 'ACEPTADA' } : linea;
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
      // El primer rollo de cada tela tiene clave fija (0) para que el servidor y el navegador
      // generen lo mismo; los que se agregan después usan el contador.
      rollos: [{ ...nuevoRollo(), clave: 0 }],
      resultado: '',
      motivoDevolucion: '',
      detalleDevolucion: '',
      justificacionParcial: '',
    })),
  );

  useEffect(() => {
    if (errores.length) alertaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [errores]);

  const actualizarLinea = (i, cambios) => setLineas((ls) => ls.map((l, j) => (j === i ? { ...l, ...cambios } : l)));

  const actualizarRollo = (i, clave, cambios) =>
    setLineas((ls) =>
      ls.map((l, j) => {
        if (j !== i) return l;
        return autoAceptar(pedido.detalles[i], { ...l, rollos: l.rollos.map((r) => (r.clave === clave ? { ...r, ...cambios } : r)) });
      }),
    );

  const agregarRollo = (i, enfocar = true) =>
    setLineas((ls) => ls.map((l, j) => (j === i ? { ...l, rollos: [...l.rollos, nuevoRollo(enfocar)] } : l)));

  const quitarRollo = (i, clave) =>
    setLineas((ls) =>
      ls.map((l, j) => (j === i ? autoAceptar(pedido.detalles[i], { ...l, rollos: l.rollos.filter((r) => r.clave !== clave) }) : l)),
    );

  const estados = pedido.detalles.map((tela, i) => estadoTela(tela, lineas[i]));
  const totalLlegado = redondear(estados.reduce((s, e) => s + e.llegado, 0));
  const totalRecibido = redondear(estados.reduce((s, e) => s + (e.resultado && e.resultado !== 'DEVUELTA' ? e.recibido : 0), 0));
  // Todo cuadra = todas las telas aceptadas (solo se pueden aceptar si están dentro de la tolerancia).
  const todoDecidido = estados.every((e) => e.resultado);
  // Algo incompleto: tela devuelta o recibida parcialmente.
  const incompleta = (e) => e.resultado === 'DEVUELTA' || e.resultado === 'PARCIAL';
  const todoBien = todoDecidido && estados.every((e) => e.resultado === 'ACEPTADA');
  // Algo se queda y algo no: el pedido se recibe parcialmente (se sugiere por defecto).
  const esParcial = todoDecidido && estados.some((e) => e.resultado !== 'DEVUELTA') && estados.some(incompleta);
  // Si se queda una parte (telas o rollos), el pedido solo puede quedar "Recibida parcialmente".
  const opcionesEstado = esParcial
    ? ['RECIBIDA_PARCIAL']
    : ESTADOS_RECEPCION_CON_PROBLEMA.filter((e) => e !== 'RECIBIDA_PARCIAL');
  const estadoElegido = opcionesEstado.includes(estadoOrden) ? estadoOrden : esParcial ? 'RECIBIDA_PARCIAL' : '';
  // Al devolver (todo o parte), la justificación se arma con las razones escritas en cada tela.
  const justificacionAutomatica = estadoElegido === 'DEVUELTA' || estadoElegido === 'RECIBIDA_PARCIAL';
  const vistaJustificacion = armarJustificacionDevolucion(
    pedido.detalles
      .map((tela, i) => ({ tela, i }))
      .filter(({ i }) => estados[i].resultado === 'DEVUELTA')
      .map(({ tela, i }) => ({ referencia: tela.referencia, motivo: estados[i].motivo, razones: estados[i].detalle })),
    '',
    pedido.detalles
      .map((tela, i) => {
        const e = estados[i];
        if (!e.recibidaParcial) return null;
        const rollos = e.rollosDevueltos.map(
          (r) => `${e.rollosValidos.indexOf(r) + 1} (${r.metros} m, ${(textoMotivoRollo(r.motivo, r.motivoOtro) || 'falta motivo').toLowerCase()})`,
        );
        const comentario = lineas[i].justificacionParcial || (rollos.length ? '' : '(falta justificar)');
        return `${tela.referencia}: se quedan ${e.recibido} m${rollos.length ? `, se devuelven los rollos ${rollos.join(', ')}` : ''}${
          comentario ? `: ${comentario}` : ''
        }`;
      })
      .filter(Boolean)
      .join('\n'),
  );

  function enviar(evento) {
    evento.preventDefault();
    setErrores([]);
    // No se guarda hasta escoger el resultado de cada tela (se acepta / parcial / se devuelve).
    const sinResultado = pedido.detalles.map((tela, i) => ({ tela, i })).filter(({ i }) => !estados[i].resultado);
    if (sinResultado.length) {
      setErrores(
        sinResultado.map(
          ({ tela, i }) => `Tela ${i + 1} (${tela.referencia}): escoge si se acepta, se recibe parcialmente o se devuelve.`,
        ),
      );
      document.getElementById(`resultado-${sinResultado[0].tela.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (!window.confirm('¿Guardar la verificación? Después no se podrá modificar.')) return;

    const datos = {
      estadoOrden: todoBien ? null : estadoElegido || null,
      justificacionEstado: todoBien || justificacionAutomatica ? '' : justificacionEstado,
      lineas: lineas.map((l, i) => ({
        ordenDetalleId: l.ordenDetalleId,
        resultado: estados[i].resultado === 'PARCIAL' ? 'ACEPTADA' : estados[i].resultado,
        parcial: estados[i].recibidaParcial,
        motivoDevolucion: estados[i].resultado === 'DEVUELTA' ? estados[i].motivo || null : null,
        detalleDevolucion: estados[i].resultado === 'DEVUELTA' ? estados[i].detalle : '',
        rollos: estados[i].rollosValidos.map((r) => ({
          metraje: r.metros,
          devuelto: estados[i].marcarRollos && r.devuelto,
          motivo: estados[i].marcarRollos && r.devuelto ? textoMotivoRollo(r.motivo, r.motivoOtro) : '',
        })),
        justificacionParcial: estados[i].recibidaParcial ? l.justificacionParcial : '',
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
          final !== 'DEVUELTA' && estados.some((e) => e.resultado !== 'DEVUELTA' && e.quedanRollos);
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
          <div className={`tarjeta ${estado.fuera && !estado.resultado ? 'borde-error' : ''}`} key={tela.id}>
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
                  {estado.devuelto > 0 && (
                    <>
                      <span>Devuelto: <strong>{formatoNumero(estado.devuelto)} m</strong></span>
                      <span>Se queda: <strong>{formatoNumero(estado.recibido)} m</strong></span>
                    </>
                  )}
                  <Comparacion pedido={tela.metrajePedido} llegado={estado.recibido} />
                </div>
                <div className="nota" style={{ marginTop: '.3rem' }}>
                  Aceptable ({PORCENTAJE}): entre {formatoNumero(estado.minimo)} y {formatoNumero(estado.maximo)} m
                  {estado.hayRollos &&
                    (estado.dentro ? (
                      <span className="comparacion completo" style={{ marginLeft: '.5rem' }}>Dentro de tolerancia</span>
                    ) : (
                      <span className="comparacion falta" style={{ marginLeft: '.5rem' }}>
                        {estado.sobra ? 'Sobran' : 'Faltan'} metros: recíbela parcialmente o devuélvela
                      </span>
                    ))}
                </div>
              </div>
              {/* Si la tela se devuelve no lleva QR: no entra al inventario. */}
              {qrs[tela.id] && estado.resultado !== 'DEVUELTA' && (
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
                <div className={`rollo ${rollo.devuelto && estado.marcarRollos ? 'rollo-devuelto' : ''}`} key={rollo.clave}>
                  <label htmlFor={`rollo-${tela.id}-${rollo.clave}`}>
                    Rollo {k + 1}{rollo.devuelto && estado.marcarRollos ? ' · se devuelve' : ''}
                  </label>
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
                      onChange={(e) => actualizarRollo(i, rollo.clave, { metros: e.target.value })}
                      onKeyDown={(e) => {
                        // Enter en el último rollo agrega uno nuevo (agiliza la digitación).
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          if (k === linea.rollos.length - 1) agregarRollo(i);
                        }
                      }}
                    />
                    <button type="button" className="peligro pequeno" title="Quitar rollo (se digitó por error)" onClick={() => quitarRollo(i, rollo.clave)}>
                      ✕
                    </button>
                  </div>
                  {estado.marcarRollos && String(rollo.metros).trim() !== '' && (
                    <label className="rollo-devolver">
                      <input
                        type="checkbox"
                        checked={rollo.devuelto}
                        onChange={(e) => actualizarRollo(i, rollo.clave, { devuelto: e.target.checked })}
                      />
                      Devolver este rollo
                    </label>
                  )}
                  {estado.marcarRollos && rollo.devuelto && !estado.porRollos && (
                    <>
                      <select
                        className="rollo-motivo"
                        required
                        aria-label={`Por qué se devuelve el rollo ${k + 1}`}
                        value={rollo.motivo}
                        onChange={(e) => actualizarRollo(i, rollo.clave, { motivo: e.target.value })}
                      >
                        <option value="">¿Por qué se devuelve? *</option>
                        {Object.entries(MOTIVOS_ROLLO).map(([valor, texto]) => (
                          <option key={valor} value={valor}>{texto}</option>
                        ))}
                      </select>
                      {rollo.motivo === 'OTRO' && (
                        <textarea
                          className="rollo-motivo rollo-motivo-otro"
                          required
                          rows={3}
                          maxLength={200}
                          placeholder="Escribe por qué se devuelve *"
                          value={rollo.motivoOtro}
                          onChange={(e) => actualizarRollo(i, rollo.clave, { motivoOtro: e.target.value })}
                        />
                      )}
                    </>
                  )}
                </div>
              ))}
            </div>
            <button type="button" className="secundario pequeno" onClick={() => agregarRollo(i)}>+ Agregar rollo</button>
            <span className="nota" style={{ marginLeft: '.75rem' }}>Tip: presiona Enter en el último rollo para agregar otro.</span>

            <div className="campo" style={{ marginTop: '1rem' }} id={`resultado-${tela.id}`}>
              <label>Resultado *</label>
              <div className="opciones">
                <label className={`opcion ${estado.resultado === 'ACEPTADA' ? 'activa ACEPTADA' : ''} ${!estado.completa ? 'deshabilitada' : ''}`}
                  title={estado.completa ? '' : 'Solo si llegó completa (dentro de la tolerancia)'}>
                  <input type="radio" name={`resultado-${tela.id}`} value="ACEPTADA" checked={estado.resultado === 'ACEPTADA'}
                    disabled={!estado.completa} onChange={() => actualizarLinea(i, { resultado: 'ACEPTADA' })} />
                  Se acepta
                </label>
                <label className={`opcion ${estado.resultado === 'PARCIAL' ? 'activa PARCIAL' : ''} ${!estado.hayRollos ? 'deshabilitada' : ''}`}>
                  <input type="radio" name={`resultado-${tela.id}`} value="PARCIAL" checked={estado.resultado === 'PARCIAL'}
                    disabled={!estado.hayRollos} onChange={() => actualizarLinea(i, { resultado: 'PARCIAL' })} />
                  Se recibe parcialmente
                </label>
                <label className={`opcion ${estado.resultado === 'DEVUELTA' ? 'activa DEVUELTA' : ''}`}>
                  <input type="radio" name={`resultado-${tela.id}`} value="DEVUELTA" checked={estado.resultado === 'DEVUELTA'}
                    onChange={() => actualizarLinea(i, { resultado: 'DEVUELTA' })} />
                  Se devuelve
                </label>
              </div>
            </div>

            {estado.recibidaParcial && (
              <div className="devolucion">
                <h3>Recepción parcial</h3>
                <p className="nota" style={{ marginTop: 0 }}>
                  Si algún rollo se devuelve, márcalo arriba con <strong>Devolver este rollo</strong> (no lleva QR ni entra al
                  inventario). Se pidieron {formatoNumero(tela.metrajePedido)} m y se quedan{' '}
                  <strong>{formatoNumero(estado.recibido)} m</strong>
                  {estado.devuelto > 0 && <> (se devuelven {formatoNumero(estado.devuelto)} m)</>}. Solo se pagará lo que se queda.
                </p>
                {!estado.quedanRollos && (
                  <div className="alerta error">Si se devuelven todos los rollos, escoge &quot;Se devuelve&quot;.</div>
                )}
                {estado.quedanRollos && estado.sobra && (
                  <div className="alerta error">
                    Aún sobran metros (máximo {formatoNumero(estado.maximo)} m): marca más rollos para devolver.
                  </div>
                )}
                <div className="campo">
                  <label htmlFor={`parcial-${tela.id}`}>
                    {estado.rollosDevueltos.length ? 'Comentario (opcional)' : '¿Por qué se recibe parcialmente? *'}
                  </label>
                  <textarea id={`parcial-${tela.id}`} rows={2} maxLength={500}
                    required={!estado.rollosDevueltos.length} minLength={estado.rollosDevueltos.length ? undefined : 10}
                    value={linea.justificacionParcial}
                    placeholder="Ej.: el rollo 2 llegó con solo 50 m; el proveedor envía lo que falta la próxima semana."
                    onChange={(e) => actualizarLinea(i, { justificacionParcial: e.target.value })} />
                </div>
              </div>
            )}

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

            {estado.porRollos && (
              <div className="alerta aviso" style={{ marginBottom: '.75rem' }}>
                <strong>Se devuelven todos los rollos</strong>, así que la tela queda como <strong>Se devuelve</strong>. Si un rollo
                sí se queda, desmárcalo.
              </div>
            )}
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
          {totalRecibido !== totalLlegado && todoDecidido && (
            <span>Se queda: <strong>{formatoNumero(totalRecibido)} m</strong></span>
          )}
          <Comparacion pedido={pedido.totalPedido} llegado={totalLlegado} />
        </div>
        {!todoDecidido ? (
          <div className="alerta aviso">Completa los rollos y el resultado de todas las telas para definir el estado del pedido.</div>
        ) : todoBien ? (
          <div className="alerta ok">
            <strong>Todo cuadra.</strong> Todas las telas llegaron completas y se aceptan: el pedido quedará como{' '}
            <strong>Recibida</strong> automáticamente.
          </div>
        ) : (
          <div className="devolucion" style={{ marginBottom: '1rem' }}>
            <h3>{esParcial ? 'El pedido se recibe parcialmente' : 'Hay telas que no cuadran'}</h3>
            <p className="nota" style={{ marginTop: 0 }}>
              {esParcial ? (
                <>Se queda una parte del pedido y otra se devuelve o no llegó completa, así que el pedido queda como <strong>Recibida parcialmente</strong>.</>
              ) : (
                <>
                  Para guardar debes escoger qué pasa con el pedido. Usa <strong>Pendiente por verificación</strong> si llegó mal pero
                  aún no se ha decidido qué hacer.
                </>
              )}
            </p>
            <div className="rejilla">
              <div className="campo">
                <label htmlFor="estadoOrden">Estado del pedido *</label>
                <select id="estadoOrden" value={estadoElegido} onChange={(e) => setEstadoOrden(e.target.value)} required
                  disabled={esParcial}>
                  {!esParcial && <option value="">Selecciona…</option>}
                  {opcionesEstado.map((valor) => (
                    <option key={valor} value={valor}>{ESTADOS_ORDEN[valor]}</option>
                  ))}
                </select>
                {(estadoElegido === 'DEVUELTA' || estadoElegido === 'RECIBIDA_PARCIAL') && (
                  <div className="nota">{ESTADOS_ORDEN[estadoElegido]} es permanente: no se podrá cambiar después.</div>
                )}
                {estadoElegido === 'RECIBIDA_PARCIAL' && (
                  <div className="nota">Solo se pagará lo que se queda (sin telas ni rollos devueltos).</div>
                )}
              </div>
              <div className="campo" style={{ gridColumn: 'span 2' }}>
                {justificacionAutomatica && (
                  <div className="justificacion-destacada compacta" style={{ marginTop: 0, marginBottom: '.6rem' }}>
                    <strong>Justificación (se arma con las razones de cada tela y rollo):</strong>
                    <div style={{ whiteSpace: 'pre-wrap' }}>{vistaJustificacion || 'Escribe las razones en cada tela.'}</div>
                  </div>
                )}
                {/* Con justificación automática (devuelta / parcial) ya no se pide comentario adicional. */}
                {!justificacionAutomatica && (
                  <>
                    <label htmlFor="justificacionEstado">Justificación (opcional)</label>
                    <textarea
                      id="justificacionEstado"
                      rows={2}
                      maxLength={1000}
                      value={justificacionEstado}
                      onChange={(e) => setJustificacionEstado(e.target.value)}
                      placeholder="Ej.: llegó mal y se está consultando con el proveedor."
                    />
                  </>
                )}
              </div>
            </div>
          </div>
        )}
        {!todoDecidido && (
          <p className="nota" style={{ marginBottom: '.5rem' }}>
            Para guardar, cada tela debe tener su resultado: se acepta, se recibe parcialmente o se devuelve.
          </p>
        )}
        <button type="submit" className="grande" disabled={enviando || !todoDecidido}>
          {enviando ? 'Guardando…' : 'Guardar verificación'}
        </button>
      </div>
    </form>
  );
}
