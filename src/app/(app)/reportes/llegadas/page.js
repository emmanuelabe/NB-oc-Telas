import { requerirRol } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { formatoMoneda, formatoNumero } from '@/lib/formato';
import Link from 'next/link';
import { atajosPeriodo, leerPeriodo, reporteLlegadas } from '@/modules/reportes/llegadas';

export const metadata = { title: 'Reporte de llegadas · Nauty Blue' };

/** Reporte de los pedidos que llegaron entre dos fechas (con atajos de semana y mes); se descarga en PDF o en Excel. */
export default async function ReporteLlegadasPage({ searchParams }) {
  await requerirRol('ADMIN', 'USUARIO');
  const sp = await searchParams;
  const periodo = leerPeriodo(sp);
  const proveedores = await prisma.proveedor.findMany({ orderBy: { nombre: 'asc' }, select: { id: true, nombre: true } });
  const proveedorId = proveedores.find((p) => String(p.id) === sp.proveedor)?.id ?? null;
  const { telas, rollos, totales } = await reporteLlegadas(periodo, { proveedorId });
  const consultaDe = (desde, hasta) =>
    new URLSearchParams({ desde, hasta, ...(proveedorId ? { proveedor: String(proveedorId) } : {}) }).toString();
  const consulta = consultaDe(periodo.desde, periodo.hasta);

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Reporte de llegadas</h1>
          <p className="ayuda" style={{ margin: 0 }}>
            Los pedidos que llegaron, rollo por rollo, con su precio y cómo están hoy. Escoge las fechas y descárgalo en PDF o en Excel.
          </p>
        </div>
        <div className="botones-descarga">
          <a href={`/reportes/llegadas/descargar?${consulta}&formato=pdf`} className="boton" download>⬇ Descargar PDF</a>
          <a href={`/reportes/llegadas/descargar?${consulta}`} className="boton" download>⬇ Descargar Excel</a>
        </div>
      </div>

      <form className="tarjeta filtros-reporte" method="get">
        <div className="filtros">
          <div className="campo">
            <label htmlFor="r-desde">Desde</label>
            <input id="r-desde" type="date" name="desde" defaultValue={periodo.desde} required />
          </div>
          <div className="campo">
            <label htmlFor="r-hasta">Hasta</label>
            <input id="r-hasta" type="date" name="hasta" defaultValue={periodo.hasta} required />
          </div>
          <div className="campo">
            <label htmlFor="r-prov">Proveedor</label>
            <select id="r-prov" name="proveedor" defaultValue={proveedorId ? String(proveedorId) : ''}>
              <option value="">Todos</option>
              {proveedores.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
          </div>
          <button type="submit">Ver</button>
        </div>
        <nav className="atajos-periodo" aria-label="Periodos rápidos">
          {atajosPeriodo().map((a) => {
            const activo = a.desde === periodo.desde && a.hasta === periodo.hasta;
            return (
              <Link key={a.texto} href={`/reportes/llegadas?${consultaDe(a.desde, a.hasta)}`} aria-current={activo ? 'true' : undefined}>
                {a.texto}
              </Link>
            );
          })}
        </nav>
      </form>

      <section className="panel" aria-labelledby="titulo-reporte" style={{ marginTop: '1rem' }}>
        <div className="panel-cabeza">
          <h2 id="titulo-reporte">{periodo.titulo}</h2>
          <p>
            {totales.pedidos} pedido{totales.pedidos === 1 ? '' : 's'} · {totales.rollosAceptados} rollos aceptados
            {totales.rollosDevueltos ? ` · ${totales.rollosDevueltos} devueltos` : ''} · {formatoNumero(totales.metrosAceptados)} m recibidos · {formatoMoneda(totales.valorRecibido)}
          </p>
        </div>
        {telas.length === 0 ? (
          <p className="vacio-panel">No llegaron pedidos en este periodo.</p>
        ) : (
          <div className="tabla-contenedor">
            <table className="tabla-apilable tabla-llegadas">
              <thead>
                <tr>
                  <th scope="col">Llegó</th>
                  <th scope="col">Pedido</th>
                  <th scope="col">Proveedor</th>
                  <th scope="col">Referencia</th>
                  <th scope="col" className="num">Precio m</th>
                  <th scope="col" className="num">Pedidos</th>
                  <th scope="col" className="num">Recibidos</th>
                  <th scope="col" className="num">Rollos</th>
                  <th scope="col" className="num">Valor recibido</th>
                  <th scope="col">Resultado</th>
                </tr>
              </thead>
              <tbody>
                {telas.map((t, i) => (
                  <tr key={i}>
                    <td data-label="Llegó">{t.fecha.split('-').reverse().join('/')}</td>
                    <td data-label="Pedido">{t.pedido}</td>
                    <td data-label="Proveedor">{t.proveedor}</td>
                    <td data-label="Referencia">{t.referencia}{t.color ? ` · ${t.color}` : ''}</td>
                    <td data-label="Precio m" className="num">{formatoMoneda(t.precio)}</td>
                    <td data-label="Pedidos" className="num">{formatoNumero(t.metrosPedidos)} m</td>
                    <td data-label="Recibidos" className="num">{formatoNumero(t.metrosAceptados)} m</td>
                    <td data-label="Rollos" className="num">{t.aceptados}{t.devueltos ? ` (+${t.devueltos} dev.)` : ''}</td>
                    <td data-label="Valor recibido" className="num">{formatoMoneda(t.valorRecibido)}</td>
                    <td data-label="Resultado">{t.resultado}{t.motivo ? `: ${t.motivo}` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {rollos.length > 0 && <p className="ayuda" style={{ margin: 0, padding: '.75rem 1.25rem' }}>El Excel trae además los {rollos.length} rollos uno por uno, con su ID, metros, precio, valor y estado de hoy.</p>}
      </section>
    </>
  );
}
