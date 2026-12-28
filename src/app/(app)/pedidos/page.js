import Link from 'next/link';
import { requerirRol } from '@/lib/auth';
import {
  contarPedidosPorEstado,
  listarPedidosDeEstado,
  listarProximasLlegadas,
  SECCIONES_PEDIDOS,
  PEDIDOS_POR_PAGINA,
} from '@/modules/ordenes-compra/service';
import { formatoMoneda, formatoNumero, formatoFechaHora } from '@/lib/formato';
import Justificacion from '@/components/Justificacion';

export const metadata = { title: 'Pedidos · Nauty Blue' };

/** Texto de cada apartado: título, nota corta del contador y descripción. */
const APARTADOS = {
  PENDIENTE: { titulo: 'Pendientes', nota: 'Aún no llegan', descripcion: 'Aún no llegan. Solo se pueden anular.' },
  POR_VERIFICAR: {
    titulo: 'Por verificar',
    nota: 'Falta decidir',
    descripcion: 'Llegaron pero algo no cuadró. Falta decidir si se reciben o se devuelven.',
  },
  RECIBIDA: { titulo: 'Recibidos', nota: 'Llegaron completos', descripcion: 'Llegaron y se recibieron completos.' },
  RECIBIDA_PARCIAL: {
    titulo: 'Recibidos parcial',
    nota: 'Se paga lo recibido',
    descripcion: 'Se recibieron unas telas y otras se devolvieron. Solo se paga lo recibido.',
  },
  DEVUELTA: { titulo: 'Devueltos', nota: 'Con justificación', descripcion: 'Devueltos al proveedor, con su justificación.' },
  ANULADA: { titulo: 'Anulados', nota: 'Cancelados', descripcion: 'Cancelados antes de llegar, con su justificación.' },
};

// En estos apartados importa ver el porqué del movimiento.
const CON_JUSTIFICACION = ['POR_VERIFICAR', 'RECIBIDA_PARCIAL', 'DEVUELTA', 'ANULADA'];

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const partes = (texto) => texto.split('-').map(Number);
/** "2026-12-02" -> "2 dic" */
const fechaCorta = (texto) => {
  if (!texto) return '—';
  const [, m, d] = partes(texto);
  return `${d} ${MESES[m - 1]}`;
};
/** "2026-12-14" -> { dia: 'lun', numero: 14 } */
const diaDeSemana = (texto) => {
  const [a, m, d] = partes(texto);
  return { dia: DIAS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()], numero: d };
};
/** Fecha (en hora de Colombia) de un instante guardado, como "AAAA-MM-DD". */
const fechaColombia = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date(iso));

function FilaPedido({ pedido, estado, pagina }) {
  const mov = pedido.ultimoMovimiento;
  const metros = pedido.telas.reduce((s, t) => s + t.metraje, 0);
  const href = `/pedidos/${pedido.id}?estado=${estado}${pagina > 1 ? `&pagina=${pagina}` : ''}`;
  const llegada = pedido.llegada ? fechaCorta(fechaColombia(pedido.llegada.registradaEn)) : '—';
  return (
    <tr>
      <th scope="row" className="celda-titulo">
        <Link href={href} className="enlace-fila">{pedido.numero}</Link>
        <span className="sub">{pedido.proveedor}</span>
      </th>
      <td data-label="Telas">
        <div className="chips-tela">
          {pedido.telas.map((t) => (
            <span className={`chip-telita${t.devuelta ? ' devuelta' : ''}`} key={t.referencia} title={t.devuelta ? 'Devuelta' : undefined}>
              {t.fotoUrl ? <img src={t.fotoUrl} alt="" data-sin-visor /> : <span className="punto" />}
              {t.referencia}
            </span>
          ))}
        </div>
      </td>
      <td data-label="Compra" className="fecha">{fechaCorta(pedido.fecha)}</td>
      {estado === 'PENDIENTE' ? (
        <td data-label="Entrada" className="fecha fecha-destacada">{fechaCorta(pedido.fechaProgramada)}</td>
      ) : (
        <td data-label="Llegada" className="fecha">{llegada}</td>
      )}
      <td data-label="Metros" className="num">{formatoNumero(metros)} m</td>
      <td data-label="Valor" className="num">
        {formatoMoneda(pedido.valorTotal)}
        {(estado === 'RECIBIDA' || estado === 'RECIBIDA_PARCIAL') && pedido.valorAPagar !== null && pedido.valorAPagar !== pedido.valorTotal && (
          <span className="a-pagar">A pagar {formatoMoneda(pedido.valorAPagar)}</span>
        )}
      </td>
      {estado !== 'PENDIENTE' && (
        <td data-label="Última acción">
          {mov ? (
            <div>
              <span className="nota">{formatoFechaHora(mov.fecha)} · {mov.usuario}</span>
              {CON_JUSTIFICACION.includes(estado) && <Justificacion texto={mov.justificacion} compacta />}
            </div>
          ) : (
            <span className="nota">Sin movimientos</span>
          )}
        </td>
      )}
    </tr>
  );
}

function ProximasLlegadas({ llegadas }) {
  return (
    <aside className="llegadas" aria-labelledby="titulo-llegadas">
      <h2 id="titulo-llegadas">Próximas llegadas</h2>
      <p>Según la fecha de entrada de cada orden.</p>
      {llegadas.length === 0 ? (
        <p className="llegadas-pie">Ninguna orden pendiente tiene fecha de entrada.</p>
      ) : (
        <ol>
          {llegadas.map((l) => {
            const { dia, numero } = diaDeSemana(l.fecha);
            return (
              <li key={l.id}>
                <Link href={`/pedidos/${l.id}?estado=PENDIENTE`}>
                  <span className="llegada-dia">
                    <span>{dia}</span>
                    <strong>{numero}</strong>
                  </span>
                  <span>
                    <span className="codigo">{l.numero}</span>
                    {l.atrasada && <span className="etiqueta atrasada">Atrasada</span>}
                    <span className="sub">{l.proveedor}</span>
                    <span className="sub">
                      {l.telas} {l.telas === 1 ? 'tela' : 'telas'} · {formatoNumero(l.metros)} m
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      )}
    </aside>
  );
}

export default async function PedidosPage({ searchParams }) {
  await requerirRol('ADMIN', 'USUARIO');
  const sp = await searchParams;
  const estado = SECCIONES_PEDIDOS.includes(sp.estado) ? sp.estado : 'PENDIENTE';
  const pagina = Math.max(1, parseInt(typeof sp.pagina === 'string' ? sp.pagina : '', 10) || 1);

  const [conteo, pedidos, llegadas] = await Promise.all([
    contarPedidosPorEstado(),
    listarPedidosDeEstado(estado, { pagina }),
    estado === 'PENDIENTE' ? listarProximasLlegadas() : Promise.resolve(null),
  ]);
  const total = conteo[estado];
  const paginas = Math.max(1, Math.ceil(total / PEDIDOS_POR_PAGINA));
  const apartado = APARTADOS[estado];

  const tabla = (
    <section className="panel" aria-labelledby="titulo-apartado">
      <div className="panel-cabeza">
        <h2 id="titulo-apartado">{apartado.titulo}</h2>
        <p>{apartado.descripcion}</p>
      </div>
      {pedidos.length === 0 ? (
        <div className="vacio">
          <p>No hay pedidos en este apartado.</p>
          {estado === 'PENDIENTE' && <Link href="/ordenes/nueva" className="boton">+ Crear una orden</Link>}
        </div>
      ) : (
        <div className="tabla-contenedor">
          <table className="tabla-pedidos tabla-apilable">
            <thead>
              <tr>
                <th scope="col">Orden</th>
                <th scope="col">Telas</th>
                <th scope="col">Compra</th>
                <th scope="col">{estado === 'PENDIENTE' ? 'Entrada' : 'Llegada'}</th>
                <th scope="col" className="num">Metros</th>
                <th scope="col" className="num">Valor</th>
                {estado !== 'PENDIENTE' && <th scope="col">Última acción</th>}
              </tr>
            </thead>
            <tbody>
              {pedidos.map((p) => <FilaPedido key={p.id} pedido={p} estado={estado} pagina={pagina} />)}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Pedidos</h1>
          <p className="ayuda" style={{ margin: 0 }}>
            Todo lo que se le compró a los proveedores, separado por estado. Haz clic en un pedido para ver su detalle.
          </p>
        </div>
        <Link href="/ordenes/nueva" className="boton boton-con-icono">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
            <path d="M12 5v14M5 12h14" />
          </svg>
          Nueva orden de compra
        </Link>
      </div>

      <nav className="contadores" aria-label="Apartados de pedidos">
        {SECCIONES_PEDIDOS.map((e) => (
          <Link
            key={e}
            href={`/pedidos?estado=${e}`}
            className={`contador${e === estado ? ' activo' : ''}`}
            aria-current={e === estado ? 'page' : undefined}
          >
            <span className="contador-titulo">{APARTADOS[e].titulo}</span>
            <span className="contador-numero">{conteo[e]}</span>
            <span className="contador-nota">{APARTADOS[e].nota}</span>
          </Link>
        ))}
      </nav>

      {llegadas ? (
        <div className="pedidos-con-lado">
          {tabla}
          <ProximasLlegadas llegadas={llegadas} />
        </div>
      ) : (
        tabla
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
