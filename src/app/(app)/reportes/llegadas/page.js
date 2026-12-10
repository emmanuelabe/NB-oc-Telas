import { requerirRol } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { formatoMoneda, formatoNumero } from '@/lib/formato';
import { leerPeriodo, reporteLlegadas } from '@/modules/reportes/llegadas';

export const metadata = { title: 'Reporte de llegadas · Nauty Blue' };

/** Reporte de los pedidos que llegaron en una semana, un mes o un rango de fechas; se descarga en Excel. */
export default async function ReporteLlegadasPage({ searchParams }) {
  await requerirRol('ADMIN', 'USUARIO');
  const sp = await searchParams;
  const periodo = leerPeriodo(sp);
  const proveedores = await prisma.proveedor.findMany({ orderBy: { nombre: 'asc' }, select: { id: true, nombre: true } });
  const proveedorId = proveedores.find((p) => String(p.id) === sp.proveedor)?.id ?? null;
  const { telas, rollos, totales } = await reporteLlegadas(periodo, { proveedorId });
  const consulta = new URLSearchParams({
    tipo: periodo.tipo,
    ...(periodo.tipo === 'semana' ? { fecha: periodo.fecha } : {}),
    ...(periodo.tipo === 'mes' ? { mes: periodo.mes } : {}),
    ...(periodo.tipo === 'rango' ? { desde: periodo.desde, hasta: periodo.hasta } : {}),
    ...(proveedorId ? { proveedor: String(proveedorId) } : {}),
  }).toString();

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Reporte de llegadas</h1>
          <p className="ayuda" style={{ margin: 0 }}>
            Los pedidos que llegaron, rollo por rollo, con su precio y cómo están hoy. Escoge el periodo y descárgalo en Excel.
          </p>
        </div>
        <a href={`/reportes/llegadas/descargar?${consulta}`} className="boton" download>⬇ Descargar Excel</a>
      </div>

      <form className="tarjeta filtros filtros-reporte" method="get">
        <div className="campo">
          <label htmlFor="r-tipo">Periodo</label>
          <select id="r-tipo" name="tipo" defaultValue={periodo.tipo}>
            <option value="semana">Semana</option>
            <option value="mes">Mes</option>
            <option value="rango">Rango de fechas</option>
          </select>
        </div>
        <div className="campo solo-semana">
          <label htmlFor="r-fecha">Semana (un día de ella)</label>
          <input id="r-fecha" type="date" name="fecha" defaultValue={periodo.fecha} />
        </div>
        <div className="campo solo-mes">
          <label htmlFor="r-mes">Mes</label>
          <input id="r-mes" type="month" name="mes" defaultValue={periodo.mes} />
        </div>
        <div className="campo solo-rango">
          <label htmlFor="r-desde">Desde</label>
          <input id="r-desde" type="date" name="desde" defaultValue={periodo.desde} />
        </div>
        <div className="campo solo-rango">
          <label htmlFor="r-hasta">Hasta</label>
          <input id="r-hasta" type="date" name="hasta" defaultValue={periodo.hasta} />
        </div>
        <div className="campo">
          <label htmlFor="r-prov">Proveedor</label>
          <select id="r-prov" name="proveedor" defaultValue={proveedorId ? String(proveedorId) : ''}>
            <option value="">Todos</option>
            {proveedores.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
        </div>
        <button type="submit">Ver</button>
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
