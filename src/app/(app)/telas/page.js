import Link from 'next/link';
import { requerirRol } from '@/lib/auth';
import { listarCategoriasTelas, pedidosDeTelas } from '@/modules/telas/service';
import { cambiarFotoTelaAction, crearTelaAction, cambiarActivaTelaAction } from '@/modules/telas/actions';
import { formatoNumero, ESTADOS_ORDEN, RESULTADOS_RECEPCION } from '@/lib/formato';
import NuevaTelaForm from './NuevaTelaForm';
import ListaTelas from './ListaTelas';
import CambiarFoto from './CambiarFoto';
import BotonActivaTela from './BotonActivaTela';
import { qrColorSvg } from '@/lib/qr';

export const metadata = { title: 'Telas · Nauty Blue' };

const texto = (v) => (typeof v === 'string' ? v : '');
const rollosTxt = (n) => `${n} rollo${n === 1 ? '' : 's'}`;

/**
 * Telas: se escoge una tela (categoría, ej. Jacquard) y se ven sus colores y sus pedidos.
 * Una tela es referencia + color (ej. JACQUARD · Azul).
 */
export default async function TelasPage({ searchParams }) {
  const sesion = await requerirRol('ADMIN', 'USUARIO', 'VERIFICADOR');
  const esAdmin = sesion.rol === 'ADMIN';
  const puedeEditar = sesion.rol !== 'VERIFICADOR';
  const sp = await searchParams;

  const categorias = await listarCategoriasTelas();
  const elegida = categorias.find((c) => c.slug === texto(sp.tipo)) ?? null;
  const colorElegido = elegida?.colores.find((c) => String(c.id) === texto(sp.tela)) ?? null;
  const idsFiltro = elegida ? (colorElegido ? [colorElegido.id] : elegida.colores.map((c) => c.id)) : [];
  const pedidos = elegida ? await pedidosDeTelas(idsFiltro) : [];
  // Cada color de la tela tiene su propio QR.
  const qrs = elegida
    ? Object.fromEntries(await Promise.all(elegida.colores.map(async (c) => [c.id, await qrColorSvg(c.id)])))
    : {};
  const enlace = (telaId) => `/telas?tipo=${elegida.slug}${telaId ? `&tela=${telaId}` : ''}`;

  return (
    <>
      <div className="encabezado">
        <h1>Telas</h1>
        <Link href="/telas/escanear" className="boton">📷 Escáner</Link>
      </div>
      <p className="ayuda">
        Escoge una tela para ver sus colores y sus pedidos. Una tela se identifica por su referencia y su color.
      </p>
      {puedeEditar && <NuevaTelaForm accion={crearTelaAction} />}

      {categorias.length === 0 ? (
        <div className="tarjeta vacio">
          <p>No hay telas registradas.</p>
        </div>
      ) : (
        <div className="inventario">
          <ListaTelas
            categorias={categorias.map((c) => ({
              slug: c.slug,
              nombre: c.nombre,
              colores: c.colores.length,
              busqueda: c.colores.flatMap((x) => [x.referencia, x.color ?? '']),
              inactiva: c.colores.every((x) => !x.activa),
            }))}
            elegida={elegida?.slug ?? null}
          />

          <div className="inventario-detalle">
            {!elegida ? (
              <div className="tarjeta vacio">← Escoge una tela para ver sus colores y pedidos.</div>
            ) : (
              <>
                <div className="tarjeta">
                  <div className="encabezado" style={{ marginBottom: '.25rem' }}>
                    <h2 style={{ margin: 0 }}>Tela: {elegida.nombre}</h2>
                  </div>

                  <h3>Colores</h3>
                  <div className="tabla-contenedor">
                    <table className="tabla-apilable">
                      <thead>
                        <tr>
                          <th>QR</th>
                          <th>Color</th>
                          <th>Referencia</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {elegida.colores.map((c) => (
                          <tr key={c.id} className={c.activa ? '' : 'tela-inactiva'}>
                            <td data-label="QR">
                              <div
                                className="qr-tabla qr-ampliable"
                                data-titulo={`QR de ${c.referencia}${c.color ? ` · ${c.color}` : ''}`}
                                title="Toca para ver el QR en grande"
                                dangerouslySetInnerHTML={{ __html: qrs[c.id] }}
                              />
                            </td>
                            <td data-label="Color" className="celda-titulo">
                              <span className="ref-con-foto">
                                {c.fotoUrl ? <img src={c.fotoUrl} alt={c.etiqueta} /> : <span className="sin-foto-mini" />}
                                <Link href={enlace(c.id)} scroll={false}>{c.color ?? 'Sin color'}</Link>
                                {!c.activa && <span className="etiqueta inactivo">Deshabilitada</span>}
                              </span>
                            </td>
                            <td data-label="Referencia">{c.referencia}</td>
                            <td className="celda-accion">
                              {!puedeEditar && (
                                <Link href={`/telas/${c.id}/qr`} className="boton secundario pequeno">🏷 Imprimir QR</Link>
                              )}
                              {puedeEditar && (
                                <div className="acciones-tela" style={{ marginTop: 0 }}>
                                  <Link href={`/telas/${c.id}/qr`} className="boton secundario pequeno">🏷 Imprimir QR</Link>
                                  {esAdmin && c.activa && <CambiarFoto accion={cambiarFotoTelaAction.bind(null, c.id)} />}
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

                {elegida.colores.length > 1 && (
                  <div className="chips-color">
                    <span className="nota">Ver pedidos de:</span>
                    <Link href={enlace(null)} scroll={false} className={`chip ${colorElegido ? '' : 'activo'}`}>Todos los colores</Link>
                    {elegida.colores.map((c) => (
                      <Link key={c.id} href={enlace(c.id)} scroll={false} className={`chip ${colorElegido?.id === c.id ? 'activo' : ''}`}>
                        {c.etiqueta}
                      </Link>
                    ))}
                  </div>
                )}

                <h2>Pedidos de {elegida.nombre}{colorElegido ? ` · ${colorElegido.etiqueta}` : ''}</h2>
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
                                      {' '}· {RESULTADOS_RECEPCION[t.resultado] ?? t.resultado}: {rollosTxt(t.rollos)}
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
        </div>
      )}
    </>
  );
}
