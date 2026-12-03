import Link from 'next/link';
import { listarOrdenes } from '@/modules/ordenes-compra/service';
import { listarProveedores } from '@/modules/proveedores/service';
import { formatoMoneda, esFechaValida } from '@/lib/formato';
import BuscadorOrdenes from './BuscadorOrdenes';
import EtiquetaEstado from '@/components/EtiquetaEstado';

export const metadata = { title: 'Órdenes de compra · Nauty Blue' };

const texto = (v) => (typeof v === 'string' ? v : '');
const TIPOS = ['compra', 'llegada', 'referencia', 'proveedor'];

/** Lee la búsqueda de la URL. Solo se aplican los campos del tipo de búsqueda escogido. */
function leerBusqueda(sp) {
  let tipo = texto(sp.tipo);
  // Enlaces sin "tipo" (ej.: "Ver órdenes" desde Telas) buscan por referencia.
  if (!TIPOS.includes(tipo)) tipo = texto(sp.referencia).trim() ? 'referencia' : '';
  const fecha = (v) => (esFechaValida(texto(v)) ? v : '');
  const busqueda = { tipo, desde: '', hasta: '', referencia: '', proveedorId: null };

  if (tipo === 'compra' || tipo === 'llegada') {
    busqueda.desde = fecha(sp.desde);
    busqueda.hasta = fecha(sp.hasta);
  } else if (tipo === 'referencia') {
    busqueda.referencia = texto(sp.referencia).trim();
  } else if (tipo === 'proveedor') {
    const id = parseInt(texto(sp.proveedor), 10);
    busqueda.proveedorId = Number.isInteger(id) && id > 0 ? id : null;
  }
  return busqueda;
}

export default async function OrdenesPage({ searchParams }) {
  const sp = await searchParams;
  const busqueda = leerBusqueda(sp);
  const pagina = Math.max(1, parseInt(texto(sp.pagina), 10) || 1);

  const [{ ordenes, total, paginas }, proveedores] = await Promise.all([
    listarOrdenes({
      referencia: busqueda.referencia,
      // Fecha de compra = fecha de la orden; fecha de llegada = fecha programada.
      desde: busqueda.tipo === 'compra' ? busqueda.desde : '',
      hasta: busqueda.tipo === 'compra' ? busqueda.hasta : '',
      progDesde: busqueda.tipo === 'llegada' ? busqueda.desde : '',
      progHasta: busqueda.tipo === 'llegada' ? busqueda.hasta : '',
      proveedorId: busqueda.proveedorId,
      pagina,
    }),
    listarProveedores(),
  ]);
  const hayFiltros = Boolean(busqueda.tipo);

  const enlacePagina = (p) => {
    const params = new URLSearchParams();
    if (busqueda.tipo) params.set('tipo', busqueda.tipo);
    if (busqueda.desde) params.set('desde', busqueda.desde);
    if (busqueda.hasta) params.set('hasta', busqueda.hasta);
    if (busqueda.referencia) params.set('referencia', busqueda.referencia);
    if (busqueda.proveedorId) params.set('proveedor', String(busqueda.proveedorId));
    params.set('pagina', String(p));
    return `/ordenes?${params.toString()}`;
  };

  return (
    <>
      <div className="encabezado">
        <h1>Órdenes de compra</h1>
        <Link href="/ordenes/nueva" className="boton">+ Nueva orden</Link>
      </div>
      <p className="ayuda">Busca una orden y presiona <strong>Ver</strong> para abrir su detalle.</p>

      <BuscadorOrdenes
        proveedores={proveedores.map((p) => ({ id: p.id, nombre: p.nombre, activo: p.activo }))}
        inicial={busqueda}
      />

      <div className="tarjeta tabla-contenedor" style={{ padding: 0 }}>
        {ordenes.length === 0 ? (
          <div className="vacio">
            {hayFiltros ? (
              <>
                <p>No encontramos órdenes con esa búsqueda.</p>
                <Link href="/ordenes" className="boton secundario">Ver todas las órdenes</Link>
              </>
            ) : (
              <>
                <p>Aún no hay órdenes registradas.</p>
                <Link href="/ordenes/nueva" className="boton">Crear la primera orden</Link>
              </>
            )}
          </div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>N° OC</th>
                <th>Fecha compra</th>
                <th>Fecha llegada</th>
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
                  <td><EtiquetaEstado estado={o.estado} movimiento={o.ultimoMovimiento} /></td>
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
