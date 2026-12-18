import Link from 'next/link';
import { requerirRol } from '@/lib/auth';
import { listarCategoriasTelas, pedidosDeTelas, proveedoresPorTela } from '@/modules/telas/service';
import { cambiarFotoTelaAction, crearTelaAction, cambiarActivaTelaAction } from '@/modules/telas/actions';
import { formatoNumero, formatoMoneda, formatoFechaHora, ESTADOS_ORDEN, RESULTADOS_RECEPCION, resultadoTela, normalizarBusqueda } from '@/lib/formato';
import { redondear } from '@/lib/reglas';
import NuevaTelaForm from './NuevaTelaForm';
import TablaTelas from './TablaTelas';
import { listarTelasConInventario } from '@/modules/inventario/service';
import { colorDe } from '@/lib/colores';
import CambiarFoto from './CambiarFoto';
import BotonActivaTela from './BotonActivaTela';
import { qrRolloSvg, qrSinOcSvg, barrasRolloSvg, barrasSinOcSvg } from '@/lib/qr';
import { rollosRegistrados } from '@/modules/escaneos/service';
import EtiquetaQR, { lineasEtiquetaRollo } from '@/components/EtiquetaQR';
import { saldosPorTela, movimientosDeTelas, TIPOS_MOVIMIENTO, MATERIALES, ROLES_CON_PRECIOS } from '@/modules/movimientos-tela/service';
import { registrarMovimientoAction, actualizarDatosTelaAction, cambiarUbicacionRolloAction } from '@/modules/movimientos-tela/actions';
import MovimientoTelaForm from './MovimientoTelaForm';
import DatosTelaForm from './DatosTelaForm';
import UbicacionRollo from './UbicacionRollo';

export const metadata = { title: 'Inventario Telas · Nauty Blue' };

const texto = (v) => (typeof v === 'string' ? v : '');
const rollosTxt = (n) => `${n} rollo${n === 1 ? '' : 's'}`;

/**
 * Telas: se escoge una tela (categoría, ej. Jacquard) y se ven sus colores y sus pedidos.
 * Una tela es referencia + color (ej. JACQUARD · Azul).
 */
export default async function TelasPage({ searchParams }) {
  const sesion = await requerirRol('ADMIN', 'USUARIO', 'VERIFICADOR', 'CORTE');
  const esAdmin = sesion.rol === 'ADMIN';
  // El administrador de corte solo consulta: no crea telas ni imprime QR (eso es de Compras y Recepción).
  const soloConsulta = sesion.rol === 'CORTE';
  const puedeEditar = sesion.rol !== 'VERIFICADOR' && !soloConsulta;
  // Quien entra a Corte puede abrir la ficha técnica de la OP en que se usó cada rollo.
  const veCorte = sesion.rol === 'ADMIN' || soloConsulta;
  // Precios y valores: solo Administrador y Compras.
  const vePrecios = ROLES_CON_PRECIOS.includes(sesion.rol);
  // Ubicación de los rollos con QR: Administrador, Compras y Recepción.
  const editaUbicacion = sesion.rol !== 'CORTE';
  const sp = await searchParams;

  const [categorias, provPorTela, saldosTodos, conQr] = await Promise.all([
    listarCategoriasTelas(),
    proveedoresPorTela(),
    saldosPorTela(null),
    listarTelasConInventario(),
  ]);
  // Metros con QR en bodega por tela (rollo por rollo) y sin QR (lo del Drive y sus movimientos).
  const metrosQr = new Map(conQr.flatMap((c) => c.colores.map((x) => [x.id, x.metros])));
  const metrosDe = (id) => Math.max(0, saldosTodos[id]?.metros ?? 0) + (metrosQr.get(id) ?? 0);
  const elegida = categorias.find((c) => c.slug === texto(sp.tipo)) ?? null;
  const proveedor = texto(sp.prov);
  const busqueda = texto(sp.q).trim();
  // Colores que se muestran: solo los que coinciden con la búsqueda y el proveedor. Si la búsqueda
  // es el nombre de la tela (ej. "satin") se muestran todos sus colores.
  const q = normalizarBusqueda(busqueda);
  const colores = (elegida?.colores ?? []).filter((c) => {
    const provs = provPorTela[c.id] ?? [];
    if (proveedor && !provs.includes(proveedor)) return false;
    if (!q || normalizarBusqueda(elegida.nombre).includes(q)) return true;
    return [c.referencia, c.color, ...provs].some((t) => normalizarBusqueda(t).includes(q));
  });
  const colorElegido = colores.find((c) => String(c.id) === texto(sp.tela)) ?? null;
  const idsFiltro = colorElegido ? [colorElegido.id] : colores.map((c) => c.id);
  const [pedidos, rollos, saldos, movimientos] = idsFiltro.length
    ? await Promise.all([
        pedidosDeTelas(idsFiltro, 100, proveedor),
        rollosRegistrados(idsFiltro),
        saldosPorTela(colores.map((c) => c.id)),
        movimientosDeTelas(idsFiltro, 60),
      ])
    : [[], [], {}, []];
  // Inventario sin QR (lo que venía del Drive y los movimientos hechos a mano).
  const saldoSinQr = idsFiltro.reduce((a, id) => a + (saldos[id]?.metros ?? 0), 0);
  const valorSinQr = idsFiltro.reduce((a, id) => a + (saldos[id]?.valor ?? 0), 0);
  const tiposPermitidos = Object.entries(TIPOS_MOVIMIENTO)
    .filter(([, t]) => t.roles.includes(sesion.rol))
    .map(([valor, t]) => ({ valor, texto: t.texto, pideOp: t.pideOp, pideMotivo: Boolean(t.pideMotivo) }))
    // Primero lo más común en bodega.
    .sort((a, b) => ['SALIDA_CORTE', 'MUESTRA', 'REPOSICION', 'DEVOLUCION', 'AJUSTE', 'ENTRADA'].indexOf(a.valor) -
      ['SALIDA_CORTE', 'MUESTRA', 'REPOSICION', 'DEVOLUCION', 'AJUSTE', 'ENTRADA'].indexOf(b.valor));
  // En bodega: los que no están en corte ni agotados, con su saldo (lo que queda después de cortar).
  const enBodega = rollos.filter((r) => r.estado === 'bodega');
  const metrosRollos = enBodega.reduce((s, r) => s + (r.saldo ?? 0), 0);
  // Cada rollo tiene su propio QR (el mismo de su etiqueta de verificación).
  const qrs = Object.fromEntries(
    await Promise.all(rollos.map(async (r) => [r.id, await (r.rolloId ? qrRolloSvg(r.rolloId) : qrSinOcSvg(r.rolloSinOcId))])),
  );
  // Y su código de barras (para la pistola lectora), con el ID del rollo.
  const barras = Object.fromEntries(rollos.map((r) => [r.id, r.rolloId ? barrasRolloSvg(r.rolloId) : barrasSinOcSvg(r.rolloSinOcId)]));
  const extra = `${busqueda ? `&q=${encodeURIComponent(busqueda)}` : ''}${proveedor ? `&prov=${encodeURIComponent(proveedor)}` : ''}`;
  const enlace = (telaId) => `/telas?tipo=${elegida.slug}${telaId ? `&tela=${telaId}` : ''}${extra}`;

  return (
    <>
      <div className="encabezado">
        <h1>Inventario Telas</h1>
        <Link href="/telas/escanear" className="boton">📷 Escáner</Link>
      </div>
      <p className="ayuda">
        Busca una tela y tócala para ver sus colores, metros, rollos y movimientos. Una tela se identifica por su referencia y su color.
      </p>
      {puedeEditar && <NuevaTelaForm accion={crearTelaAction} />}

      {categorias.length === 0 ? (
        <div className="tarjeta vacio">
          <p>No hay telas registradas.</p>
        </div>
      ) : (
        <>
          <div className={`inventario-b ${elegida ? 'con-panel' : ''}`}>
            <TablaTelas
              categorias={categorias.map((c) => {
                const metros = c.colores.reduce((t, x) => t + metrosDe(x.id), 0);
                return {
                  slug: c.slug,
                  nombre: c.nombre,
                  metros: Math.round(metros * 100) / 100,
                  materiales: [...new Set(c.colores.map((x) => x.material).filter(Boolean))],
                  subtipos: [...new Set(c.colores.map((x) => x.subtipo).filter(Boolean))],
                  ubicaciones: [...new Set(c.colores.flatMap((x) => saldosTodos[x.id]?.ubicaciones ?? []))],
                  colores: c.colores.map((x) => ({ id: x.id, etiqueta: x.etiqueta })),
                  busqueda: [
                    ...c.colores.flatMap((x) => [x.referencia, x.color ?? '', x.uso ?? '', ...(saldosTodos[x.id]?.ubicaciones ?? [])]),
                    ...c.colores.flatMap((x) => provPorTela[x.id] ?? []),
                  ],
                  inactiva: c.colores.every((x) => !x.activa),
                };
              })}
              elegida={elegida?.slug ?? null}
              busquedaInicial={busqueda}
              proveedor={proveedor}
            />
            {elegida && (
              <aside className="tarjeta panel-tela">
                <h2>{elegida.nombre}</h2>
                <div className="datos-tela">
                  {[...new Set(elegida.colores.map((x) => x.material).filter(Boolean))].map((m) => (
                    <span key={m} className={`tag-tejido tag-${m.toLowerCase()}`}>{MATERIALES[m]}</span>
                  ))}
                  {(() => {
                    const ub = [...new Set(elegida.colores.flatMap((x) => saldosTodos[x.id]?.ubicaciones ?? []))];
                    return ub.length ? <span className="nota">Ubic. {ub.slice(0, 3).join(' · ')}</span> : null;
                  })()}
                </div>
                <div className="total-panel">{formatoNumero(redondear(elegida.colores.reduce((t, x) => t + metrosDe(x.id), 0)))} m</div>
                <div className="nota" style={{ marginBottom: '.4rem' }}>
                  {elegida.colores.length} color{elegida.colores.length === 1 ? '' : 'es'}
                </div>
                <ul className="colores-panel">
                  {[...elegida.colores].sort((a, b) => metrosDe(b.id) - metrosDe(a.id)).map((x) => (
                    <li key={x.id} className={colorElegido?.id === x.id ? 'activo' : ''}>
                      <Link href={enlace(x.id)} scroll={false}>
                        <span className="punto-color" style={{ background: colorDe(x.etiqueta) }} /> {x.etiqueta}
                      </Link>
                      <strong>{metrosDe(x.id) > 0.005 ? `${formatoNumero(redondear(metrosDe(x.id)))} m` : <span className="nota">Liquidado</span>}</strong>
                    </li>
                  ))}
                </ul>
                <div className="acciones-panel">
                  <a href="#movimientos" className="boton pequeno">+ Registrar movimiento</a>
                  <a href="#movimientos" className="boton secundario pequeno">Ver movimientos</a>
                  <a href="#detalle-tela" className="boton secundario pequeno">Rollos y pedidos</a>
                </div>
              </aside>
            )}
          </div>

          <div className="inventario-detalle" id="detalle-tela">
            {!elegida ? null : (
              <>
                <div className="tarjeta">
                  <div className="encabezado" style={{ marginBottom: '.25rem' }}>
                    <h2 style={{ margin: 0 }}>Tela: {elegida.nombre}</h2>
                  </div>

                  <h3>Colores</h3>
                  {colores.length < elegida.colores.length && (
                    <p className="nota" style={{ marginTop: 0 }}>
                      Mostrando {colores.length} de {elegida.colores.length} colores
                      {busqueda ? ` que coinciden con "${busqueda}"` : ''}
                      {proveedor ? ` comprados a ${proveedor}` : ''}.{' '}
                      <Link href={`/telas?tipo=${elegida.slug}`} scroll={false}>Ver todos</Link>
                    </p>
                  )}
                  <div className="tabla-contenedor">
                    <table className="tabla-apilable">
                      <thead>
                        <tr>
                          <th>Color</th>
                          <th>Referencia</th>
                          <th>Material · subtipo · uso</th>
                          <th className="num">Sin QR</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {colores.map((c) => (
                          <tr key={c.id} className={c.activa ? '' : 'tela-inactiva'}>
                            <td data-label="Color" className="celda-titulo">
                              <span className="ref-con-foto">
                                {c.fotoUrl ? <img src={c.fotoUrl} alt={c.etiqueta} /> : <span className="sin-foto-mini" />}
                                <Link href={enlace(c.id)} scroll={false}>{c.color ?? 'Sin color'}</Link>
                                {!c.activa && <span className="etiqueta inactivo">Deshabilitada</span>}
                              </span>
                            </td>
                            <td data-label="Referencia">{c.referencia}</td>
                            <td data-label="Material">
                              <span className="datos-tela">
                                {c.material && <span className="etiqueta">{MATERIALES[c.material]}</span>}
                                {c.subtipo && c.subtipo !== c.material && <span className="etiqueta">{c.subtipo}</span>}
                                {c.uso && <span className="nota">{c.uso}</span>}
                                {!c.material && !c.subtipo && !c.uso && '—'}
                              </span>
                            </td>
                            <td data-label="Sin QR" className="num">
                              {saldos[c.id] ? (
                                <>
                                  {formatoNumero(saldos[c.id].metros)} m
                                  {saldos[c.id].metros <= 0.005 && <span className="nota" style={{ display: 'block' }}>Liquidado</span>}
                                </>
                              ) : '—'}
                            </td>
                            <td className="celda-accion">
                              {!puedeEditar && !soloConsulta && (
                                <div className="acciones-tela" style={{ marginTop: 0 }}>
                                  <Link href={`/telas/${c.id}/sin-oc`} className="boton secundario pequeno">🏷 Imprimir QR sin OC</Link>
                                </div>
                              )}
                              {puedeEditar && (
                                <div className="acciones-tela" style={{ marginTop: 0 }}>
                                  <Link href={`/telas/${c.id}/sin-oc`} className="boton secundario pequeno">🏷 Imprimir QR sin OC</Link>
                                  {esAdmin && c.activa && <CambiarFoto accion={cambiarFotoTelaAction.bind(null, c.id)} />}
                                  {vePrecios && <DatosTelaForm accion={actualizarDatosTelaAction.bind(null, c.id)} tela={c} />}
                                  <BotonActivaTela
                                    id={c.id}
                                    referencia={c.color ? `${c.referencia} ${c.color}` : c.referencia}
                                    activa={c.activa}
                                    accion={cambiarActivaTelaAction}
                                  />
                                </div>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {colores.length > 1 && (
                  <div className="chips-color">
                    <span className="nota">Ver rollos y pedidos de:</span>
                    <Link href={enlace(null)} scroll={false} className={`chip ${colorElegido ? '' : 'activo'}`}>Todos los colores</Link>
                    {colores.map((c) => (
                      <Link key={c.id} href={enlace(c.id)} scroll={false} className={`chip ${colorElegido?.id === c.id ? 'activo' : ''}`}>
                        {c.etiqueta}
                      </Link>
                    ))}
                  </div>
                )}

                <div className="encabezado" style={{ marginBottom: '.5rem' }}>
                  <h2 style={{ margin: 0 }}>
                    Rollos{colorElegido ? ` · ${colorElegido.etiqueta}` : ''} ({enBodega.length} en bodega
                    {rollos.length > enBodega.length ? ` de ${rollos.length}` : ''})
                  </h2>
                  {!soloConsulta && rollos.some((r) => r.estado !== 'agotado') && (
                    <Link href={`/telas/qr-rollos?telas=${idsFiltro.join(',')}`} className="boton secundario pequeno">
                      🏷 Imprimir QR de estos rollos
                    </Link>
                  )}
                </div>
                <div className="tarjeta tabla-contenedor" style={{ padding: 0 }}>
                  {rollos.length === 0 ? (
                    <p className="vacio">
                      Aún no hay rollos registrados. Cada rollo se registra al escanear su QR en el Escáner (las etiquetas de
                      los rollos salen después de verificar el pedido; sin pedido, usa &quot;Imprimir QR sin OC&quot;).
                    </p>
                  ) : (
                    <table className="tabla-apilable">
                      <thead>
                        <tr>
                          <th>QR</th>
                          <th>ID</th>
                          <th>Color</th>
                          <th>Rollo</th>
                          <th className="num">Metros</th>
                          <th>Ubicación</th>
                          <th>Estado</th>
                          <th>Pedido donde llegó</th>
                          <th>Registrado</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rollos.map((r) => (
                          <tr key={r.id}>
                            <td data-label="QR">
                              <div
                                className="qr-ampliable codigos-tabla"
                                data-titulo={`Etiqueta del rollo ${r.codigo}`}
                                title="Toca para ver la etiqueta en grande"
                              >
                                <div className="qr-tabla" dangerouslySetInnerHTML={{ __html: qrs[r.id] }} />
                                <div className="barras barras-tabla" dangerouslySetInnerHTML={{ __html: barras[r.id] }} />
                                {/* La etiqueta (sin los dibujos) para verla en grande en el visor. */}
                                <div hidden className="etiqueta-para-visor">
                                  <EtiquetaQR tipo={r.referencia} color={r.color} codigo={r.codigo} lineas={lineasEtiquetaRollo(r)} />
                                </div>
                              </div>
                            </td>
                            <td data-label="ID" className="celda-titulo">{r.codigo}</td>
                            <td data-label="Color">{r.color ?? r.referencia}</td>
                            <td data-label="Rollo">{r.rollo ? `${r.rollo} de ${r.totalRollos}` : '—'}</td>
                            <td data-label="Metros" className="num">
                              {r.saldo !== null ? `${formatoNumero(r.saldo)} m` : '—'}
                              {r.metraje !== null && r.saldo !== r.metraje && <span className="nota"> · llegó con {formatoNumero(r.metraje)} m</span>}
                            </td>
                            <td data-label="Ubicación">
                              <UbicacionRollo
                                accion={cambiarUbicacionRolloAction.bind(null, { rolloId: r.rolloId, rolloSinOcId: r.rolloSinOcId })}
                                ubicacion={r.ubicacion}
                                editable={editaUbicacion && r.estado !== 'agotado'}
                              />
                            </td>
                            <td data-label="Estado">
                              <span className={`etiqueta ${{ bodega: 'RECIBIDA', corte: 'PENDIENTE', agotado: 'ANULADA' }[r.estado]}`}>
                                {{ bodega: 'En bodega', corte: 'En corte', agotado: 'Agotado' }[r.estado]}
                              </span>
                              {r.ops.length > 0 && (
                                <span className="nota" style={{ display: 'block' }}>
                                  {r.estado === 'corte' ? 'En la OP ' : 'Se usó en OP '}
                                  {r.ops.map((op, i) => (
                                    <span key={op}>
                                      {i > 0 && ', '}
                                      {veCorte ? <Link href={`/corte/fichas?q=${encodeURIComponent(op)}`}>{op}</Link> : op}
                                    </span>
                                  ))}
                                </span>
                              )}
                            </td>
                            <td data-label="Pedido donde llegó">
                              {r.sinOc ? (
                                <span className="etiqueta PENDIENTE">QR solicitado sin OC</span>
                              ) : !r.numero ? (
                                '—'
                              ) : puedeEditar ? (
                                <Link href={`/ordenes/${r.ordenId}`}>{r.numero}</Link>
                              ) : (
                                r.numero
                              )}
                            </td>
                            <td data-label="Registrado">
                              {formatoFechaHora(r.fecha)}
                              <span className="nota"> · {r.usuario}</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td colSpan={4}>Total en bodega</td>
                          <td className="num">{formatoNumero(redondear(metrosRollos))} m</td>
                          <td colSpan={4} />
                        </tr>
                      </tfoot>
                    </table>
                  )}
                </div>

                <div className="encabezado" style={{ marginBottom: '.25rem' }}>
                  <h2 style={{ margin: 0 }} id="movimientos">Inventario sin QR{colorElegido ? ` · ${colorElegido.etiqueta}` : ''}</h2>
                </div>
                <div className="tarjeta">
                  <p className="nota" style={{ marginTop: 0 }}>
                    La tela que ya estaba en bodega antes del aplicativo (cargada del Drive) no tiene QR: se lleva por metros
                    y sus movimientos se registran aquí. Si una OP usa esta tela, cortes busca el rollo y registra la salida.
                  </p>
                  <div className="cifras-inventario">
                    <div className="cifra"><span className="nota">Saldo sin QR</span><strong className={saldoSinQr < -0.005 ? 'num-negativo' : ''}>{formatoNumero(redondear(saldoSinQr))} m</strong></div>
                    {vePrecios && <div className="cifra"><span className="nota">Valor</span><strong>{formatoMoneda(valorSinQr)}</strong></div>}
                    {colorElegido && saldos[colorElegido.id]?.ubicaciones.length > 0 && (
                      <div className="cifra"><span className="nota">Ubicación</span><strong>{saldos[colorElegido.id].ubicaciones.join(' · ')}</strong></div>
                    )}
                    {colorElegido && saldos[colorElegido.id]?.anioDesde && (
                      <div className="cifra">
                        <span className="nota">Lotes</span>
                        <strong>
                          {saldos[colorElegido.id].anioDesde}
                          {saldos[colorElegido.id].anioHasta !== saldos[colorElegido.id].anioDesde ? `–${saldos[colorElegido.id].anioHasta}` : ''}
                        </strong>
                      </div>
                    )}
                    {vePrecios && colorElegido && saldos[colorElegido.id]?.ultimoPrecio && (
                      <div className="cifra"><span className="nota">Último precio</span><strong>{formatoMoneda(saldos[colorElegido.id].ultimoPrecio)}/m</strong></div>
                    )}
                  </div>
                  {colores.some((c) => c.activa) && (
                    <MovimientoTelaForm
                      key={idsFiltro.join(',')}
                      accion={registrarMovimientoAction}
                      telas={(colorElegido ? [colorElegido] : colores)
                        .filter((c) => c.activa)
                        .map((c) => ({ id: c.id, texto: `${c.color ?? 'Sin color'} · ${c.referencia}` }))}
                      tipos={tiposPermitidos}
                      vePrecios={vePrecios}
                      ultimoPrecio={colorElegido ? saldos[colorElegido.id]?.ultimoPrecio ?? null : null}
                    />
                  )}
                  {movimientos.length === 0 ? (
                    <p className="vacio">Esta tela no tiene movimientos sin QR.</p>
                  ) : (
                    <div className="tabla-contenedor">
                      <table className="tabla-apilable">
                        <thead>
                          <tr>
                            <th>Fecha</th>
                            {!colorElegido && <th>Color</th>}
                            <th>Movimiento</th>
                            <th className="num">Metros</th>
                            <th>OP</th>
                            <th>Detalle</th>
                            {vePrecios && <th className="num">$/metro</th>}
                            <th>Registró</th>
                          </tr>
                        </thead>
                        <tbody>
                          {movimientos.map((m) => (
                            <tr key={m.id}>
                              <td data-label="Fecha">{m.fecha}</td>
                              {!colorElegido && <td data-label="Color">{m.color ?? m.referencia}</td>}
                              <td data-label="Movimiento">{TIPOS_MOVIMIENTO[m.tipo]?.texto ?? m.tipo}</td>
                              <td data-label="Metros" className={`num ${m.metros < 0 ? 'num-negativo' : ''}`}>
                                {m.metros > 0 ? '+' : ''}{formatoNumero(m.metros)}
                              </td>
                              <td data-label="OP">
                                {m.op ? (veCorte ? <Link href={`/corte/fichas?q=${encodeURIComponent(m.op)}`}>{m.op}</Link> : m.op) : '—'}
                              </td>
                              <td data-label="Detalle">
                                {[
                                  m.rollos ? `${m.rollos} rollo${m.rollos === 1 ? '' : 's'}` : null,
                                  m.metrosPorRollo ? `(${m.metrosPorRollo})` : null,
                                  m.ubicacion ? `Ubic. ${m.ubicacion}` : null,
                                  m.anioLote && m.tipo === 'ENTRADA' ? `lote ${m.anioLote}` : null,
                                  vePrecios && m.factura ? `Fact. ${m.factura}` : null,
                                  m.motivo,
                                ].filter(Boolean).join(' · ') || '—'}
                              </td>
                              {vePrecios && <td data-label="$/metro" className="num">{m.precioMetro !== null ? formatoMoneda(m.precioMetro) : '—'}</td>}
                              <td data-label="Registró">{m.origen === 'DRIVE' ? <span className="nota">Drive</span> : m.usuario ?? '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {movimientos.length === 60 && <p className="nota">Se muestran los últimos 60 movimientos.</p>}
                    </div>
                  )}
                </div>

                <h2>
                  Pedidos de {elegida.nombre}{colorElegido ? ` · ${colorElegido.etiqueta}` : ''}
                  {proveedor ? ` · proveedor ${proveedor}` : ''}
                </h2>
                <div className="tarjeta tabla-contenedor" style={{ padding: 0 }}>
                  {pedidos.length === 0 ? (
                    <p className="vacio">Esta tela aún no tiene pedidos.</p>
                  ) : (
                    <table className="tabla-apilable">
                      <thead>
                        <tr>
                          <th>N° OC</th>
                          <th>Compra</th>
                          <th>Proveedor</th>
                          <th>Estado</th>
                          <th>Telas en el pedido</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pedidos.map((p) => (
                          <tr key={p.id}>
                            <td data-label="N° OC" className="celda-titulo">
                              {puedeEditar ? <Link href={`/ordenes/${p.id}`}>{p.numero}</Link> : p.numero}
                            </td>
                            <td data-label="Compra">{p.fecha}</td>
                            <td data-label="Proveedor">{p.proveedor}</td>
                            <td data-label="Estado"><span className={`etiqueta ${p.estado}`}>{ESTADOS_ORDEN[p.estado]}</span></td>
                            <td data-label="Telas">
                              {p.telas.map((t) => (
                                <div key={t.id} className="tela-pedida">
                                  <strong>{t.referencia}</strong> · {formatoNumero(t.metraje)} m pedidos
                                  {t.rollos !== null && (
                                    <span className="nota">
                                      {' '}· {RESULTADOS_RECEPCION[resultadoTela(t.resultado, t.parcial)] ?? t.resultado}: {rollosTxt(t.rollos)}
                                    </span>
                                  )}
                                </div>
                              ))}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </>
            )}
          </div>
        </>
      )}
    </>
  );
}
