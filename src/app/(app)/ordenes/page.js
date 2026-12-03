import Link from 'next/link';
import { listarOrdenes } from '@/modules/ordenes-compra/service';
import { formatoMoneda, ESTADOS_ORDEN, esFechaValida } from '@/lib/formato';

export const metadata = { title: 'Órdenes de compra · Nauty Blue' };

const texto = (v) => (typeof v === 'string' ? v : '');

export default async function OrdenesPage({ searchParams }) {
  const sp = await searchParams;
  const referencia = texto(sp.referencia).trim();
  const desde = esFechaValida(texto(sp.desde)) ? sp.desde : '';
  const hasta = esFechaValida(texto(sp.hasta)) ? sp.hasta : '';
  const progDesde = esFechaValida(texto(sp.progDesde)) ? sp.progDesde : '';
  const progHasta = esFechaValida(texto(sp.progHasta)) ? sp.progHasta : '';
  const pagina = Math.max(1, parseInt(texto(sp.pagina), 10) || 1);

  const { ordenes, total, paginas } = await listarOrdenes({ referencia, desde, hasta, progDesde, progHasta, pagina });
  const hayFiltros = referencia || desde || hasta || progDesde || progHasta;

  const enlacePagina = (p) => {
    const params = new URLSearchParams();
    if (referencia) params.set('referencia', referencia);
    if (desde) params.set('desde', desde);
    if (hasta) params.set('hasta', hasta);
    if (progDesde) params.set('progDesde', progDesde);
    if (progHasta) params.set('progHasta', progHasta);
    params.set('pagina', String(p));
    return `/ordenes?${params.toString()}`;
  };

  return (
    <>
      <div className="encabezado">
        <h1>Órdenes de compra</h1>
        <Link href="/ordenes/nueva" className="boton">+ Nueva orden</Link>
      </div>

      <form className="tarjeta filtros" method="get">
        <div className="campo">
          <label htmlFor="referencia">Referencia de tela</label>
          <input id="referencia" name="referencia" defaultValue={referencia} placeholder="Ej: LIC-204" />
        </div>
        <div className="campo">
          <label htmlFor="desde">Fecha orden desde</label>
          <input id="desde" name="desde" type="date" defaultValue={desde} />
        </div>
        <div className="campo">
          <label htmlFor="hasta">Fecha orden hasta</label>
          <input id="hasta" name="hasta" type="date" defaultValue={hasta} />
        </div>
        <div className="campo">
          <label htmlFor="progDesde">Programada desde</label>
          <input id="progDesde" name="progDesde" type="date" defaultValue={progDesde} />
        </div>
        <div className="campo">
          <label htmlFor="progHasta">Programada hasta</label>
          <input id="progHasta" name="progHasta" type="date" defaultValue={progHasta} />
        </div>
        <button type="submit">Buscar</button>
        {hayFiltros && <Link href="/ordenes" className="boton secundario">Limpiar</Link>}
      </form>

      <div className="tarjeta tabla-contenedor" style={{ padding: 0 }}>
        {ordenes.length === 0 ? (
          <p className="vacio">{hayFiltros ? 'No hay órdenes con esos filtros.' : 'Aún no hay órdenes registradas.'}</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>N° OC</th>
                <th>Fecha orden</th>
                <th>Programada</th>
                <th>Proveedor</th>
                <th>Telas (referencias)</th>
                <th className="num">Valor total</th>
                <th>Estado</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {ordenes.map((o) => (
                <tr key={o.id}>
                  <td><strong>{o.numero}</strong></td>
                  <td>{o.fecha}</td>
                  <td>{o.fechaProgramada ?? '—'}</td>
                  <td>{o.proveedor.nombre}</td>
                  <td>{o.detalles.map((d) => d.referencia).join(', ')}</td>
                  <td className="num">{formatoMoneda(o.valorTotal)}</td>
                  <td><span className={`etiqueta ${o.estado}`}>{ESTADOS_ORDEN[o.estado]}</span></td>
                  <td><Link href={`/ordenes/${o.id}`}>Ver</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {paginas > 1 && (
        <div className="paginacion">
          {pagina > 1 && <Link href={enlacePagina(pagina - 1)}>← Anterior</Link>}
          <span>Página {pagina} de {paginas} · {total} órdenes</span>
          {pagina < paginas && <Link href={enlacePagina(pagina + 1)}>Siguiente →</Link>}
        </div>
      )}
    </>
  );
}
