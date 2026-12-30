import Link from 'next/link';
import { requerirRol } from '@/lib/auth';
import { formatoFechaHora } from '@/lib/formato';
import { enHoras, quedoAbierta, resumenConfeccion, TEJIDOS, textoMinutos, textoPorPrenda, porPrenda } from '@/lib/confeccion';
import { tableroConfeccion } from '@/modules/confeccion/service';

export const metadata = { title: 'Confección · Nauty Blue' };

/** Referencias en Confección: las que ya salieron de Corte, las que están en proceso y las terminadas. */
export default async function ConfeccionPage({ searchParams }) {
  await requerirRol('ADMIN', 'CONFECCION');
  const sp = await searchParams;
  const busqueda = typeof sp?.q === 'string' ? sp.q.trim().slice(0, 60) : '';
  const { porIniciar, enProceso, terminadas } = await tableroConfeccion({ busqueda });
  const ahora = Date.now();
  const total = porIniciar.length + enProceso.length + terminadas.length;

  return (
    <>
      <h1>Confección</h1>
      <p className="ayuda">Aquí llegan las referencias que Corte ya terminó. Abre una para ver su ficha y anotar cuántas personas la trabajan, a qué hora empiezan y a qué hora terminan.</p>

      <form className="tarjeta buscar-corte" role="search">
        <div className="buscar-principal" style={{ marginBottom: 0 }}>
          <label htmlFor="q-confeccion" className="sr-only">OP o referencia</label>
          <input id="q-confeccion" type="search" name="q" defaultValue={busqueda} placeholder="OP o referencia. Ej.: 11902 o 40348" autoComplete="off" />
          <button type="submit">Buscar</button>
        </div>
        {busqueda && (
          <p className="nota" style={{ margin: '.7rem 0 0' }}>
            {total ? `${total} referencia(s) con “${busqueda}”.` : `No hay referencias con “${busqueda}”. Si Corte no la ha terminado, todavía no sale aquí.`}{' '}
            <Link href="/confeccion">Ver todas</Link>
          </p>
        )}
      </form>

      <h2>En proceso <span className="cuenta-seccion">{enProceso.length}</span></h2>
      {enProceso.length === 0 ? (
        <p className="nota">No hay referencias en proceso.</p>
      ) : (
        <div className="tablero-trabajo">
          {enProceso.map((o) => {
            const { sesiones } = o.confeccion;
            const r = resumenConfeccion(sesiones, ahora);
            const enCurso = sesiones.filter((s) => !s.fin && !quedoAbierta(s, ahora));
            const olvidadas = sesiones.some((s) => quedoAbierta(s, ahora));
            return (
              <Link key={o.id} href={`/confeccion/${o.id}`} className="tarjeta orden-en-curso">
                <div className="orden-en-curso-cabeza">
                  <strong>OP {o.op}</strong>
                  <span>Ref. {o.referencia}</span>
                </div>
                <div className="nota">{TEJIDOS[o.confeccion.tejido]} · {o.confeccion.categoria} · {o.unidades ?? '—'} prendas</div>
                {o.descripcion && <div className="nota recorte">{o.descripcion}</div>}
                {olvidadas && <span className="etiqueta ficha-cambiada">Falta anotar una hora de fin</span>}
                {enCurso.length > 0 ? (
                  <ul className="conf-en-curso">
                    {enCurso.map((s) => (
                      <li key={s.id}><strong>{s.proceso.nombre}</strong>: {s.personas} {s.personas === 1 ? 'persona' : 'personas'}</li>
                    ))}
                  </ul>
                ) : (
                  <span className="nota">Nadie la está trabajando ahora</span>
                )}
                <div className="conf-tarjeta-total">{textoMinutos(r.minutos)}{enHoras(r.minutos) && <span className="nota"> ({enHoras(r.minutos)})</span>}</div>
              </Link>
            );
          })}
        </div>
      )}

      <h2>Por iniciar <span className="cuenta-seccion">{porIniciar.length}</span></h2>
      {porIniciar.length === 0 ? (
        <p className="nota">No hay referencias cortadas esperando.</p>
      ) : (
        <div className="tarjeta" style={{ padding: 0 }}>
          <table className="tabla-apilable">
            <thead>
              <tr>
                <th>OP</th>
                <th>Referencia</th>
                <th>Descripción</th>
                <th className="num">Prendas cortadas</th>
                <th>Salió de Corte</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {porIniciar.map((o) => (
                <tr key={o.id}>
                  <td data-label="OP"><strong>{o.op}</strong></td>
                  <td data-label="Referencia">{o.referencia}</td>
                  <td data-label="Descripción">{o.descripcion || '—'}</td>
                  <td data-label="Prendas cortadas" className="num">{o.unidades ?? '—'}</td>
                  <td data-label="Salió de Corte">{o.cortadaEn ? formatoFechaHora(o.cortadaEn) : '—'}</td>
                  <td className="celda-accion">
                    <div className="acciones-fila">
                      <Link href={`/confeccion/${o.id}/ficha`} className="boton secundario pequeno">Ficha</Link>
                      <Link href={`/confeccion/${o.id}`} className="boton pequeno">Abrir</Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2>{busqueda ? 'Terminadas' : 'Últimas terminadas'} <span className="cuenta-seccion">{terminadas.length}</span></h2>
      {terminadas.length === 0 ? (
        <p className="nota">Aún no hay referencias terminadas.</p>
      ) : (
        <div className="tarjeta" style={{ padding: 0 }}>
          <table className="tabla-apilable">
            <thead>
              <tr>
                <th>OP</th>
                <th>Referencia</th>
                <th>Prenda</th>
                <th>Terminada</th>
                <th className="num">Prendas</th>
                <th className="num">Tiempo total</th>
                <th className="num">Por prenda</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {terminadas.map((o) => {
                const r = resumenConfeccion(o.confeccion.sesiones, ahora);
                return (
                  <tr key={o.id}>
                    <td data-label="OP"><strong>{o.op}</strong></td>
                    <td data-label="Referencia">{o.referencia}</td>
                    <td data-label="Prenda">{o.confeccion.categoria}<div className="nota">{TEJIDOS[o.confeccion.tejido]}</div></td>
                    <td data-label="Terminada">{formatoFechaHora(o.confeccion.terminadaEn)}</td>
                    <td data-label="Prendas" className="num">{o.unidades ?? '—'}</td>
                    <td data-label="Tiempo total" className="num">{textoMinutos(r.minutos)}</td>
                    <td data-label="Por prenda" className="num">{textoPorPrenda(porPrenda(r.persona, o.unidades))}</td>
                    <td className="celda-accion">
                      <div className="acciones-fila">
                        <Link href={`/confeccion/${o.id}/reporte`} className="boton pequeno">Reporte</Link>
                        <Link href={`/confeccion/${o.id}`} className="boton secundario pequeno">Ver</Link>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
