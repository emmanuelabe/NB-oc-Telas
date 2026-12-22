import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requerirRol } from '@/lib/auth';
import { formatoFechaHora } from '@/lib/formato';
import { formatoDuracion } from '@/lib/corte';
import { textoSalida } from '@/lib/jornada';
import {
  SUBPROCESOS,
  NOMBRE_SUBPROCESO,
  ESTADOS_SUBPROCESO,
  estadoSubproceso,
  personasActivas,
  alertaSubproceso,
  resumenTiempos,
} from '@/lib/trabajo';
import { tableroTrabajo } from '@/modules/ordenes-trabajo/service';
import { iniciarOrdenTrabajoAction } from '@/modules/ordenes-trabajo/actions';
import TiempoVivo from './TiempoVivo';
import { existenciasTelas } from '@/modules/inventario/service';
import { telaParaOrden, resumenStock, TEXTO_STOCK } from '@/lib/stock-tela';

export const metadata = { title: 'Órdenes de trabajo · Nauty Blue' };

export default async function TableroTrabajoPage({ searchParams }) {
  const sesion = await requerirRol('ADMIN', 'CORTE');
  const sp = await searchParams;
  const busqueda = typeof sp?.q === 'string' ? sp.q.trim() : '';
  const { pendientes, enProceso, finalizadas, historicas } = await tableroTrabajo({ busqueda });
  // ¿Hay tela en bodega para cada pendiente? (por las telas de su ficha)
  const catalogo = pendientes.length ? await existenciasTelas() : [];
  const stockDe = (o) => resumenStock(telaParaOrden(o, catalogo));
  // Si se buscó y salió una sola orden, se abre de una con su ficha técnica.
  const todas = [...pendientes, ...enProceso, ...finalizadas, ...historicas];
  if (busqueda && todas.length === 1) redirect(`/corte/trabajo/${todas[0].id}`);
  const ahora = Date.now();
  // Avisos de olvido: subprocesos corriendo muchas horas o en pausa hace mucho.
  const alertas = enProceso.flatMap((o) =>
    o.subprocesos
      .map((s) => ({ orden: o, tipo: s.tipo, texto: alertaSubproceso(s, ahora) }))
      .filter((a) => a.texto),
  );

  return (
    <>
      <div className="encabezado">
        <h1>Órdenes de trabajo</h1>
        {/* Crear a mano solo lo hace el administrador. */}
        {sesion.rol === 'ADMIN' && <Link href="/corte/trabajo/nueva" className="boton">+ Nueva orden de trabajo</Link>}
      </div>
      <p className="ayuda">
        Cada orden de trabajo (ficha técnica de Diseño) pasa por <strong>Trazo → Extendido → Corte → Tiqueteo</strong>. El encargado de
        cortes la inicia, cada subproceso cuenta su tiempo y su personal, y se cierra en Tiqueteo con la hoja de corte. A las{' '}
        {textoSalida()} los tiempos que sigan corriendo se pausan solos.
      </p>

      <form className="tarjeta buscar-corte" role="search">
        <div className="buscar-principal">
          <label htmlFor="q-trabajo" className="sr-only">OP o referencia</label>
          <input id="q-trabajo" type="search" name="q" defaultValue={busqueda} placeholder="Busca por OP o referencia. Ej.: 11902 o 40348"
            autoComplete="off" />
          <button type="submit">Buscar</button>
        </div>
        {busqueda && (
          <p className="nota" style={{ marginBottom: 0 }}>
            {todas.length ? `${todas.length} orden(es) con “${busqueda}”.` : `No hay órdenes de trabajo con “${busqueda}”.`}{' '}
            <Link href="/corte/trabajo">Ver todas</Link>
          </p>
        )}
      </form>

      {alertas.length > 0 && (
        <div className="alerta aviso" role="status">
          <strong>Revisen estos tiempos:</strong>
          <ul>
            {alertas.map((a) => (
              <li key={`${a.orden.id}-${a.tipo}`}>
                <Link href={`/corte/trabajo/${a.orden.id}#${a.tipo.toLowerCase()}`}>OP {a.orden.op} · {NOMBRE_SUBPROCESO[a.tipo]}</Link>: {a.texto}
              </li>
            ))}
          </ul>
        </div>
      )}

      <h2>En proceso <span className="cuenta-seccion">{enProceso.length}</span></h2>
      {enProceso.length === 0 ? (
        <p className="nota">No hay órdenes en proceso. Inicia una de las pendientes.</p>
      ) : (
        <div className="tablero-trabajo">
          {enProceso.map((o) => (
            <Link key={o.id} href={`/corte/trabajo/${o.id}`} className="tarjeta orden-en-curso">
              <div className="orden-en-curso-cabeza">
                <strong>OP {o.op}</strong>
                <span>Ref. {o.referencia}</span>
              </div>
              {o.cambioDisenoEn && <span className="etiqueta ficha-cambiada">Diseño cambió la ficha</span>}
              {o.descripcion && <div className="nota recorte">{o.descripcion}</div>}
              <ul className="pasos-trabajo">
                {SUBPROCESOS.map((tipo) => {
                  const s = o.subprocesos.find((x) => x.tipo === tipo);
                  const estado = estadoSubproceso(s, o.subprocesos);
                  const activos = personasActivas(s);
                  return (
                    <li key={tipo} className={`paso-trabajo ${estado}`}>
                      <span className="paso-nombre">{NOMBRE_SUBPROCESO[tipo]}</span>
                      <span className="paso-estado">{ESTADOS_SUBPROCESO[estado]}</span>
                      {s.tramos.length > 0 && <TiempoVivo tramos={s.tramos} ahoraServidor={ahora} />}
                      {activos.length > 0 && <span className="paso-personas">{activos.map((p) => p.nombre).join(', ')}</span>}
                    </li>
                  );
                })}
              </ul>
              <div className="nota">
                Iniciada {o.iniciadaEn ? formatoFechaHora(o.iniciadaEn) : '—'}
                {o.ordenCorte ? ' · Hoja de corte lista' : ''}
              </div>
            </Link>
          ))}
        </div>
      )}

      <h2>Pendientes <span className="cuenta-seccion">{pendientes.length}</span></h2>
      {pendientes.length === 0 ? (
        <p className="nota">No hay órdenes de trabajo pendientes.</p>
      ) : (
        <div className="tarjeta" style={{ padding: 0 }}>
          <table className="tabla-apilable">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>OP</th>
                <th>Referencia</th>
                <th>Descripción</th>
                <th>Montada</th>
                <th>Tela en bodega</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {pendientes.map((o) => (
                <tr key={o.id}>
                  <td data-label="Fecha">{o.fecha ?? '—'}</td>
                  <td data-label="OP"><strong>{o.op}</strong></td>
                  <td data-label="Referencia">{o.referencia}</td>
                  <td data-label="Descripción">{o.descripcion || '—'}</td>
                  <td data-label="Montada">
                    {formatoFechaHora(o.archivoModificado ?? o.creadoEn)}
                    {o.origen !== 'MANUAL' && <div className="nota">desde Excel de Diseño</div>}
                  </td>
                  <td data-label="Tela en bodega">
                    <EstadoStock resumen={stockDe(o)} ordenId={o.id} />
                  </td>
                  <td className="celda-accion">
                    <div className="acciones-fila">
                      <Link href={`/corte/trabajo/${o.id}`} className="boton secundario pequeno">Ver ficha</Link>
                      <form action={iniciarOrdenTrabajoAction}>
                        <input type="hidden" name="id" value={o.id} />
                        <button type="submit" className="pequeno">▶ Iniciar</button>
                      </form>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2>{busqueda ? 'Finalizadas' : 'Últimas finalizadas'} <span className="cuenta-seccion">{finalizadas.length}</span></h2>
      {finalizadas.length === 0 ? (
        <p className="nota">Aún no hay órdenes de trabajo finalizadas.</p>
      ) : (
        <div className="tarjeta" style={{ padding: 0 }}>
          <table className="tabla-apilable">
            <thead>
              <tr>
                <th>OP</th>
                <th>Referencia</th>
                <th>Finalizada</th>
                <th className="num">Tiempo total</th>
                <th className="num">De principio a fin</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {finalizadas.map((o) => {
                const r = resumenTiempos(o.subprocesos);
                return (
                  <tr key={o.id}>
                    <td data-label="OP"><strong>{o.op}</strong></td>
                    <td data-label="Referencia">{o.referencia}</td>
                    <td data-label="Finalizada">{o.finalizadaEn ? formatoFechaHora(o.finalizadaEn) : '—'}</td>
                    <td data-label="Tiempo total" className="num">{formatoDuracion(r.suma)}</td>
                    <td data-label="De principio a fin" className="num">{formatoDuracion(r.principioAFin)}</td>
                    <td className="celda-accion">
                      <Link href={`/corte/trabajo/${o.id}`} className="boton secundario pequeno">Ver</Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {historicas.length > 0 && (
        <>
          <h2>Históricas de Diseño <span className="cuenta-seccion">{historicas.length}</span></h2>
          <p className="nota">OP viejas de la carpeta de Diseño. Se pueden ver e imprimir; si hay que volver a cortar una, ábrela y mándala a pendientes.</p>
          <div className="tarjeta" style={{ padding: 0 }}>
            <table className="tabla-apilable">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>OP</th>
                  <th>Referencia</th>
                  <th>Descripción</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {historicas.map((o) => (
                  <tr key={o.id}>
                    <td data-label="Fecha">{o.fecha ?? '—'}</td>
                    <td data-label="OP"><strong>{o.op}</strong></td>
                    <td data-label="Referencia">{o.referencia}</td>
                    <td data-label="Descripción">{o.descripcion || '—'}</td>
                    <td className="celda-accion">
                      <Link href={`/corte/trabajo/${o.id}`} className="boton secundario pequeno">Ver ficha</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}

/** Etiqueta de la lista de pendientes: el peor estado de las telas de la ficha. */
function EstadoStock({ resumen, ordenId }) {
  if (!resumen) return <span className="nota">La ficha no trae telas</span>;
  const varias = resumen.n > 1 ? ` (${resumen.n} telas)` : '';
  const texto = resumen.estado === 'FALTA' ? 'No alcanza' : TEXTO_STOCK[resumen.estado];
  return (
    <Link href={`/corte/trabajo/${ordenId}#tela-bodega`} className={`etiqueta stock ${resumen.estado}`}>
      {texto}{resumen.estado === 'HAY' ? '' : varias}
    </Link>
  );
}
