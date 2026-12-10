import Link from 'next/link';
import { requerirRol } from '@/lib/auth';
import { formatoFechaHora, formatoNumero } from '@/lib/formato';
import { listarPorCerrar, listarCerradas, ordenesParaSalida } from '@/modules/salidas-rollo/service';
import { consultarRolloAction, sacarRolloAction, cerrarSalidaAction } from '@/modules/salidas-rollo/actions';
import SacarRollo from './SacarRollo';
import CerrarSalida from './CerrarSalida';

export const metadata = { title: 'Rollos en corte · Nauty Blue' };

const m = (v) => (v === null || v === undefined ? '—' : `${formatoNumero(v)} m`);

/** Tela, color y de dónde viene el rollo, en una línea. */
function DescripcionRollo({ rollo }) {
  return (
    <>
      <strong>{rollo.tela}</strong>
      {rollo.color && ` · ${rollo.color}`}
      <span className="sub">
        {rollo.pedido ? `Pedido ${rollo.pedido} · rollo ${rollo.numero} de ${rollo.total}` : 'Sin orden de compra'}
      </span>
    </>
  );
}

/**
 * Rollos en corte: el cortador líder escanea el QR al sacar un rollo de bodega y escoge la orden.
 * El rollo queda "por cerrar" hasta anotar cuántos metros se usaron (o que se gastó todo);
 * lo que sobra vuelve a bodega con el mismo QR.
 */
export default async function RollosEnCortePage({ searchParams }) {
  await requerirRol('ADMIN', 'CORTE');
  const orden = Number((await searchParams)?.orden) || null;
  const [porCerrar, cerradas, ordenes] = await Promise.all([listarPorCerrar(), listarCerradas(15), ordenesParaSalida()]);

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Rollos en corte</h1>
          <p className="ayuda" style={{ margin: 0, maxWidth: '44rem' }}>
            Escanea el QR del rollo cuando lo saques de bodega. Al terminar, anota cuántos metros se usaron: se restan del
            rollo y, si sobra tela, vuelve a bodega con el mismo QR.
          </p>
        </div>
      </div>

      <div className="rollos-rejilla">
        <SacarRollo ordenes={ordenes} ordenInicial={ordenes.some((o) => o.id === orden) ? orden : null} consultar={consultarRolloAction} sacar={sacarRolloAction} />

        <section className="panel" aria-labelledby="titulo-por-cerrar">
          <div className="panel-cabeza">
            <h2 id="titulo-por-cerrar">Por cerrar {porCerrar.length > 0 && <span className="chip-aviso">{porCerrar.length}</span>}</h2>
            <p>Rollos que salieron de bodega y falta anotar cuánto se usó.</p>
          </div>
          {porCerrar.length === 0 ? (
            <p className="vacio-panel">No hay rollos por cerrar. Todo lo que salió ya está anotado.</p>
          ) : (
            <ul className="lista-salidas">
              {porCerrar.map((s) => (
                <li key={s.id} className="salida">
                  <div className="salida-cabeza">
                    <span className="codigo-rollo">{s.rollo.codigo}</span>
                    <span className="chip-rol rol-VERIFICADOR">En corte</span>
                  </div>
                  <p className="salida-tela"><DescripcionRollo rollo={s.rollo} /></p>
                  <dl className="salida-datos">
                    <div><dt>Orden</dt><dd><Link href={`/corte/ordenes/${s.orden.id}`}>{s.orden.codigo}</Link></dd></div>
                    <div><dt>Salió con</dt><dd>{m(s.metrosAntes)}</dd></div>
                    <div><dt>Lo sacó</dt><dd>{s.sacadoPor} · {formatoFechaHora(s.sacadoEn)}</dd></div>
                  </dl>
                  <CerrarSalida salida={{ id: s.id, codigo: s.rollo.codigo, metrosAntes: s.metrosAntes, ordenId: s.orden.id }} accion={cerrarSalidaAction} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="panel" aria-labelledby="titulo-cerrados">
        <div className="panel-cabeza">
          <h2 id="titulo-cerrados">Últimos rollos cerrados</h2>
          <p>Lo que se usó de cada rollo y con cuántos metros volvió a bodega.</p>
        </div>
        {cerradas.length === 0 ? (
          <p className="vacio-panel">Todavía no se ha cerrado ningún rollo.</p>
        ) : (
          <div className="tabla-contenedor">
            <table className="tabla-apilable">
              <thead>
                <tr>
                  <th scope="col">Rollo</th>
                  <th scope="col">Orden</th>
                  <th scope="col" className="num">Salió con</th>
                  <th scope="col" className="num">Se usó</th>
                  <th scope="col" className="num">Quedó</th>
                  <th scope="col">Cerró</th>
                </tr>
              </thead>
              <tbody>
                {cerradas.map((s) => (
                  <tr key={s.id}>
                    <th scope="row" className="celda-titulo">
                      <span className="codigo-rollo">{s.rollo.codigo}</span>
                      <span className="sub">{s.rollo.tela}{s.rollo.color && ` · ${s.rollo.color}`}</span>
                    </th>
                    <td data-label="Orden"><Link href={`/corte/ordenes/${s.orden.id}`}>{s.orden.codigo}</Link></td>
                    <td data-label="Salió con" className="num">{m(s.metrosAntes)}</td>
                    <td data-label="Se usó" className="num">{s.gastoTodo && s.metrosUsados === null ? 'Todo' : m(s.metrosUsados)}</td>
                    <td data-label="Quedó" className="num">
                      {s.metrosQuedan > 0 ? <strong>{m(s.metrosQuedan)}</strong> : <span className="etiqueta ANULADA">Agotado</span>}
                    </td>
                    <td data-label="Cerró">{s.cerradoPor} <span className="sub">{formatoFechaHora(s.cerradoEn)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
