import Link from 'next/link';
import { requerirRol } from '@/lib/auth';
import { listarOrdenes } from '@/modules/ordenes-compra/service';
import { listarProveedores } from '@/modules/proveedores/service';
import { formatoMoneda, esFechaValida } from '@/lib/formato';
import BuscadorOrdenes from './BuscadorOrdenes';
import EtiquetaEstado from '@/components/EtiquetaEstado';

export const metadata = { title: 'Órdenes de compra · Nauty Blue' };

const texto = (v) => (typeof v === 'string' ? v : '');
const TIPOS = ['numero', 'compra', 'llegada', 'referencia', 'proveedor'];

/** Lee la búsqueda de la URL. Solo se aplican los campos del tipo de búsqueda escogido. */
function leerBusqueda(sp) {
  let tipo = texto(sp.tipo);
  // Enlaces sin "tipo" (ej.: "Ver órdenes" desde Telas) buscan por referencia.
  if (!TIPOS.includes(tipo)) tipo = texto(sp.referencia).trim() ? 'referencia' : '';
  const fecha = (v) => (esFechaValida(texto(v)) ? v : '');
  const busqueda = { tipo, desde: '', hasta: '', numero: '', referencia: '', proveedorId: null };

  if (tipo === 'compra' || tipo === 'llegada') {
    // Se busca un solo día exacto.
    const dia = fecha(sp.fecha) || fecha(sp.desde);
    busqueda.desde = dia;
    busqueda.hasta = dia;
    if (!dia) busqueda.tipo = '';
  } else if (tipo === 'numero') {
    busqueda.numero = texto(sp.numero).trim().toUpperCase();
    if (!busqueda.numero) busqueda.tipo = '';
  } else if (tipo === 'referencia') {
    busqueda.referencia = texto(sp.referencia).trim();
  } else if (tipo === 'proveedor') {
    const id = parseInt(texto(sp.proveedor), 10);
    busqueda.proveedorId = Number.isInteger(id) && id > 0 ? id : null;
  }
  return busqueda;
}

export default async function OrdenesPage({ searchParams }) {
  await requerirRol('ADMIN', 'USUARIO');
  const sp = await searchParams;
  const busqueda = leerBusqueda(sp);
  const pagina = Math.max(1, parseInt(texto(sp.pagina), 10) || 1);

  const [{ ordenes, total, paginas }, proveedores] = await Promise.all([
    listarOrdenes({
      numero: busqueda.numero,
      referencia: busqueda.referencia,
      // Fecha de compra = fecha de la orden; fecha de llegada = cuando llegó o, si no ha llegado, cuando debe llegar.
      desde: busqueda.tipo === 'compra' ? busqueda.desde : '',
      hasta: busqueda.tipo === 'compra' ? busqueda.hasta : '',
      llegaDesde: busqueda.tipo === 'llegada' ? busqueda.desde : '',
      llegaHasta: busqueda.tipo === 'llegada' ? busqueda.hasta : '',
      proveedorId: busqueda.proveedorId,
      pagina,
    }),
    listarProveedores(),
  ]);
  const hayFiltros = Boolean(busqueda.tipo);
  const nombreProveedor = proveedores.find((p) => p.id === busqueda.proveedorId)?.nombre;
  const NOMBRE_FECHA = { compra: 'fecha de compra', llegada: 'fecha de llegada' };
  let descripcionBusqueda = '';
  if (busqueda.tipo === 'compra' || busqueda.tipo === 'llegada') {
    descripcionBusqueda = `con ${NOMBRE_FECHA[busqueda.tipo]} el ${busqueda.desde}`;
  } else if (busqueda.tipo === 'numero') {
    descripcionBusqueda = `con el número "${busqueda.numero}"`;
  } else if (busqueda.tipo === 'referencia') {
    descripcionBusqueda = `con la referencia "${busqueda.referencia}"`;
  } else if (busqueda.tipo === 'proveedor') {
    descripcionBusqueda = `del proveedor ${nombreProveedor ?? ''}`;
  }

  const enlacePagina = (p) => {
    const params = new URLSearchParams();
    if (busqueda.tipo) params.set('tipo', busqueda.tipo);
    if (busqueda.desde) params.set('fecha', busqueda.desde);
    if (busqueda.numero) params.set('numero', busqueda.numero);
    if (busqueda.referencia) params.set('referencia', busqueda.referencia);
    if (busqueda.proveedorId) params.set('proveedor', String(busqueda.proveedorId));
    params.set('pagina', String(p));
    return `/ordenes?${params.toString()}`;
  };

  return (
    <>
      <h1>Órdenes de compra</h1>
      <p className="ayuda">Busca una orden y presiona <strong>Ver</strong> para abrir su detalle.</p>

      <BuscadorOrdenes
        proveedores={proveedores.map((p) => ({ id: p.id, nombre: p.nombre, activo: p.activo }))}
        inicial={busqueda}
      />

      {hayFiltros && (
        <div className="alerta aviso" style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' }}>
          <span>
            Se encontraron <strong>{total}</strong> orden{total === 1 ? '' : 'es'} {descripcionBusqueda}.
          </span>
          <Link href="/ordenes">Quitar búsqueda</Link>
        </div>
      )}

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
          <table className="tabla-apilable">
            <thead>
              <tr>
                <th>N° OC</th>
                <th>Fecha compra</th>
                <th>Llegada</th>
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
                  <td data-label="N° OC" className="codigo-oc celda-titulo"><strong>{o.numero}</strong></td>
                  <td data-label="Fecha compra" className="sin-corte">{o.fecha}</td>
                  <td data-label="Llegada" className="sin-corte">
                    {o.llegada?.fecha ?? o.fechaEsperada ?? '—'}
                    {!o.llegada && o.fechaEsperada && (
                      <div className="nota">Debe llegar</div>
                    )}
                  </td>
                  <td data-label="Proveedor">{o.proveedor.nombre}</td>
                  <td data-label="Telas">{o.detalles.map((d) => d.referencia).join(', ')}</td>
                  <td data-label="Valor total" className="num">
                    {formatoMoneda(o.valorTotal)}
                    {o.valorAPagar !== null && ['RECIBIDA', 'RECIBIDA_PARCIAL'].includes(o.estado) && o.valorAPagar !== o.valorTotal && (
                      <span className="a-pagar">A pagar {formatoMoneda(o.valorAPagar)}</span>
                    )}
                  </td>
                  <td data-label="Estado"><EtiquetaEstado estado={o.estado} movimiento={o.ultimoMovimiento} /></td>
                  <td className="celda-ver"><Link href={`/ordenes/${o.id}`}>Ver</Link></td>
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
