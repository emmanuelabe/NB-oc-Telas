import Link from 'next/link';
import { requerirRol } from '@/lib/auth';
import {
  contarPedidosPorEstado,
  listarPedidosDeEstado,
  SECCIONES_PEDIDOS,
  PEDIDOS_POR_PAGINA,
} from '@/modules/ordenes-compra/service';
import { ESTADOS_ORDEN, formatoMoneda, formatoNumero, formatoFechaHora } from '@/lib/formato';
import Justificacion from '@/components/Justificacion';

export const metadata = { title: 'Pedidos · Nauty Blue' };

/** Texto de cada apartado. */
const APARTADOS = {
  PENDIENTE: { titulo: 'Pendientes', descripcion: 'Pedidos hechos que aún no han llegado. Solo se pueden anular.' },
  POR_VERIFICAR: {
    titulo: 'Por verificar',
    descripcion: 'Llegaron pero algo no cuadró. Falta decidir si se reciben o se devuelven.',
  },
  RECIBIDA: { titulo: 'Recibidos', descripcion: 'Pedidos que llegaron y se recibieron completos.' },
  RECIBIDA_PARCIAL: {
    titulo: 'Recibidos parcialmente',
    descripcion: 'Se recibieron unas telas y otras se devolvieron. Solo se paga lo recibido.',
  },
  DEVUELTA: { titulo: 'Devueltos', descripcion: 'Pedidos devueltos al proveedor, con su justificación.' },
  ANULADA: { titulo: 'Anulados', descripcion: 'Pedidos cancelados antes de llegar, con su justificación.' },
};

// En estos apartados importa ver el porqué del movimiento.
const CON_JUSTIFICACION = ['POR_VERIFICAR', 'RECIBIDA_PARCIAL', 'DEVUELTA', 'ANULADA'];

/** Indica si el pedido llegó a tiempo frente a la fecha programada. */
function Puntualidad({ llegada, programada }) {
  if (!programada) return null;
  const dias = Math.round((Date.parse(llegada) - Date.parse(programada)) / 86_400_000);
  if (dias <= 0) return <div className="texto-ok" style={{ fontSize: '.8rem' }}>A tiempo</div>;
  return <div className="texto-error" style={{ fontSize: '.8rem' }}>{dias} día{dias === 1 ? '' : 's'} de retraso</div>;
}

function TarjetaPedido({ pedido, estado }) {
  const mov = pedido.ultimoMovimiento;
  const metros = pedido.telas.reduce((s, t) => s + t.metraje, 0);
  return (
    <Link href={`/ordenes/${pedido.id}`} className="tarjeta tarjeta-pedido">
      <div className="cabecera">
        <div>
          <div className="numero">{pedido.numero}</div>
          <div>{pedido.proveedor}</div>
        </div>
        <span className={`etiqueta ${estado}`}>{ESTADOS_ORDEN[estado]}</span>
      </div>

      <div className="telas-mini">
        {pedido.telas.map((t) => (
          <span className={`tela-mini ${t.devuelta ? 'devuelta' : ''}`} key={t.referencia} title={t.devuelta ? 'Devuelta' : undefined}>
            {t.fotoUrl ? <img src={t.fotoUrl} alt="" /> : <span className="punto" />}
            {t.referencia}
          </span>
        ))}
      </div>

      <div className="datos">
        <div><span>Fecha compra</span>{pedido.fecha}</div>
        {pedido.llegada ? (
          <div>
            <span>Llegada del pedido</span>
            {formatoFechaHora(pedido.llegada.registradaEn)}
            <Puntualidad llegada={pedido.llegada.fecha} programada={pedido.fechaProgramada} />
          </div>
        ) : estado === 'RECIBIDA' ? (
          <div><span>Llegada del pedido</span>—</div>
        ) : (
          <div><span>Llegada programada</span>{pedido.fechaProgramada ?? '—'}</div>
        )}
        <div><span>Metros pedidos</span>{formatoNumero(metros)} m</div>
        <div><span>Valor total</span>{formatoMoneda(pedido.valorTotal)}</div>
        {estado === 'RECIBIDA_PARCIAL' && pedido.valorAPagar !== null && (
          <div style={{ gridColumn: '1 / -1' }}>
            <span>Valor a pagar (solo lo recibido)</span>
            <strong style={{ color: 'var(--primario)' }}>{formatoMoneda(pedido.valorAPagar)}</strong>
          </div>
        )}
      </div>

      <div className="pie">
        {mov ? (
          <>
            <div className="nota">Última acción: {formatoFechaHora(mov.fecha)} · {mov.usuario}</div>
            {CON_JUSTIFICACION.includes(estado) && <Justificacion texto={mov.justificacion} compacta />}
          </>
        ) : (
          <div className="nota">Sin movimientos todavía</div>
        )}
      </div>
    </Link>
  );
}

export default async function PedidosPage({ searchParams }) {
  await requerirRol('ADMIN', 'USUARIO');
  const sp = await searchParams;
  const estado = SECCIONES_PEDIDOS.includes(sp.estado) ? sp.estado : 'PENDIENTE';
  const pagina = Math.max(1, parseInt(typeof sp.pagina === 'string' ? sp.pagina : '', 10) || 1);

  const [conteo, pedidos] = await Promise.all([contarPedidosPorEstado(), listarPedidosDeEstado(estado, { pagina })]);
  const total = conteo[estado];
  const paginas = Math.max(1, Math.ceil(total / PEDIDOS_POR_PAGINA));
  const apartado = APARTADOS[estado];

  return (
    <>
      <div className="encabezado">
        <h1>Pedidos</h1>
        <Link href="/ordenes/nueva" className="boton">+ Nueva orden</Link>
      </div>

      <nav className="pestanas" aria-label="Apartados de pedidos">
        {SECCIONES_PEDIDOS.map((e) => (
          <Link
            key={e}
            href={`/pedidos?estado=${e}`}
            className={`pestana ${e === estado ? 'activa' : ''}`}
            aria-current={e === estado ? 'page' : undefined}
          >
            <span className="titulo">{APARTADOS[e].titulo}</span>
            <span className="cantidad">{conteo[e]}</span>
          </Link>
        ))}
      </nav>

      <h2>{apartado.titulo}</h2>
      <p className="descripcion-seccion">{apartado.descripcion} Haz clic en un pedido para ver su detalle.</p>

      {pedidos.length === 0 ? (
        <div className="tarjeta vacio">
          <p>No hay pedidos en este apartado.</p>
          {estado === 'PENDIENTE' && <Link href="/ordenes/nueva" className="boton">+ Crear una orden</Link>}
        </div>
      ) : (
        <div className="tarjetas-pedidos">
          {pedidos.map((p) => <TarjetaPedido key={p.id} pedido={p} estado={estado} />)}
        </div>
      )}

      {paginas > 1 && (
        <div className="paginacion">
          {pagina > 1 && <Link href={`/pedidos?estado=${estado}&pagina=${pagina - 1}`}>← Anterior</Link>}
          <span>Página {pagina} de {paginas} · {total} pedidos</span>
          {pagina < paginas && <Link href={`/pedidos?estado=${estado}&pagina=${pagina + 1}`}>Siguiente →</Link>}
        </div>
      )}
    </>
  );
}
