import Link from 'next/link';
import { requerirRol } from '@/lib/auth';
import { formatoMoneda, formatoNumero } from '@/lib/formato';
import { PERIODOS } from '@/lib/consumo';
import { comprasPorProveedor, consumoParaCompras } from '@/modules/compras/consumo';

export const metadata = { title: 'Qué comprar · Nauty Blue' };

const metros = (n) => `${formatoNumero(n)} m`;
const cantidad = (n, unidad) => `${formatoNumero(n)} ${unidad}`;
const guion = (n, texto) => (n > 0 ? texto : '—');
const nombre = (t) => (
  <>
    <strong>{t.tela}</strong>{t.color ? ` · ${t.color}` : ''}
    {!t.enInventario && <div className="nota">No se encontró con ese nombre en el inventario</div>}
    {t.desactivada && <div className="nota">Está desactivada en el inventario</div>}
    {t.repartida && <div className="nota">La ficha no dice cuántas prendas van de cada color: se repartieron por igual</div>}
    {t.variosColores && <div className="nota">La ficha no dice el color: se suman todos</div>}
  </>
);

/** Lo que conviene comprar para la quincena o el mes, según lo que se gasta y lo que piden las órdenes abiertas. */
export default async function QueComprarPage({ searchParams }) {
  await requerirRol('ADMIN', 'USUARIO');
  const { cada } = await searchParams;
  const clave = Object.hasOwn(PERIODOS, cada ?? '') ? cada : 'quincena';
  const d = await consumoParaCompras(clave);
  const grupos = comprasPorProveedor(d.telas);
  const alcanza = d.telas.filter((t) => t.comprar === 0);

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Qué comprar</h1>
          <p className="ayuda" style={{ margin: 0 }}>
            Compara lo que se gastó en {d.periodo.texto} ({d.cortadas} {d.cortadas === 1 ? 'orden cortada' : 'órdenes cortadas'}) con lo que piden las {d.abiertas} órdenes abiertas. Toma lo mayor y le resta lo que hay en bodega y lo que ya viene en camino.
          </p>
        </div>
        <a href={`/ordenes/consumo/descargar?cada=${clave}`} className="boton secundario" download>⬇ Descargar Excel</a>
      </div>
      <nav className="atajos-periodo" aria-label="Cada cuánto se compra">
        {Object.entries(PERIODOS).map(([k, p]) => (
          <Link key={k} href={`/ordenes/consumo?cada=${k}`} aria-current={k === clave ? 'true' : undefined}>Compra {p.nombre.toLowerCase()}</Link>
        ))}
      </nav>

      {d.sinCalculo.length > 0 && (
        <div className="alerta aviso" style={{ marginTop: '1rem' }}>
          Estas órdenes no se pudieron calcular completas porque su ficha no dice {[...new Set(d.sinCalculo.map((s) => s.falta))].slice(0, 4).join(', ')}: {[...new Set(d.sinCalculo.map((s) => s.op))].slice(0, 15).join(', ')}{new Set(d.sinCalculo.map((s) => s.op)).size > 15 ? '…' : ''}.
        </div>
      )}

      <h2>Telas por comprar <span className="cuenta-seccion">{d.telas.length - alcanza.length}</span></h2>
      {grupos.length === 0 && <div className="tarjeta">Con lo que hay en bodega y lo que viene en camino alcanza.</div>}
      {grupos.map((g) => (
        <section className="panel compra-grupo" key={g.proveedor || 'sin'}>
          <div className="panel-cabeza">
            <div>
              <h3>{g.proveedor || 'Sin compras anteriores en la app'}</h3>
              <p>{metros(g.metros)}{g.valor > 0 ? ` · ${formatoMoneda(g.valor)} con el precio de la última compra` : ''}</p>
            </div>
            {g.enlace && <Link href={g.enlace} className="boton">Hacer orden de compra</Link>}
          </div>
          <div className="tabla-contenedor">
            <TablaTelas telas={g.telas} conCompra />
          </div>
        </section>
      ))}

      {alcanza.length > 0 && (
        <details className="tarjeta">
          <summary>Telas que alcanzan ({alcanza.length})</summary>
          <div className="tabla-contenedor" style={{ marginTop: '.8rem' }}><TablaTelas telas={alcanza} /></div>
        </details>
      )}

      <h2>Insumos <span className="cuenta-seccion">{d.insumos.length}</span></h2>
      <p className="ayuda">La app todavía no lleva inventario de insumos: a lo que se necesita réstale lo que tengan guardado.</p>
      {d.insumos.length === 0 ? <div className="tarjeta">No hay consumo de insumos en este periodo.</div> : (
        <div className="tabla-contenedor">
          <table className="tabla-apilable">
            <thead><tr><th scope="col">Insumo</th><th scope="col" className="num">Se gastó</th><th scope="col" className="num">Piden las órdenes abiertas</th><th scope="col" className="num">Se necesita</th></tr></thead>
            <tbody>
              {d.insumos.map((i) => (
                <tr key={`${i.insumo}|${i.unidad}`}>
                  <td data-label="Insumo"><strong>{i.insumo}</strong>{i.sinCantidad.length > 0 && <div className="nota">La ficha no dice cuánto lleva: OP {i.sinCantidad.slice(0, 5).join(', ')}{i.sinCantidad.length > 5 ? '…' : ''}</div>}</td>
                  <td data-label="Se gastó" className="num">{guion(i.gastado, cantidad(i.gastado, i.unidad))}</td>
                  <td data-label="Piden las órdenes abiertas" className="num">{guion(i.piden, cantidad(i.piden, i.unidad))}</td>
                  <td data-label="Se necesita" className="num"><strong>{guion(i.pedir, cantidad(i.pedir, i.unidad))}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2>Consumo promedio por referencia <span className="cuenta-seccion">{d.referencias.length}</span></h2>
      <p className="ayuda">Referencias cortadas en el periodo o con orden abierta. El promedio real sale de todas las veces que se han cortado.</p>
      {d.referencias.length > 0 && (
        <div className="tabla-contenedor">
          <table className="tabla-apilable">
            <thead><tr><th scope="col">Referencia</th><th scope="col">Tela</th><th scope="col" className="num">Promedio real por prenda</th><th scope="col" className="num">El de la ficha</th><th scope="col" className="num">Prendas cortadas</th><th scope="col">Órdenes abiertas</th></tr></thead>
            <tbody>
              {d.referencias.flatMap((r) => (r.telas.length ? r.telas : [{ tela: '—', real: null, teorico: null }]).map((t, i) => (
                <tr key={`${r.referencia}|${i}`}>
                  <td data-label="Referencia"><strong>{r.referencia}</strong>{i === 0 && r.descripcion && <div className="nota">{r.descripcion}</div>}</td>
                  <td data-label="Tela">{t.tela}</td>
                  <td data-label="Promedio real por prenda" className="num"><strong>{t.real ? `${String(t.real).replace('.', ',')} m` : 'Sin cortar'}</strong></td>
                  <td data-label="El de la ficha" className="num">{t.teorico ? `${String(t.teorico).replace('.', ',')} m` : '—'}</td>
                  <td data-label="Prendas cortadas" className="num">{r.prendas ? formatoNumero(r.prendas) : '—'}</td>
                  <td data-label="Órdenes abiertas">{r.abiertas.join(', ') || '—'}</td>
                </tr>
              )))}
            </tbody>
          </table>
        </div>
      )}
      <p className="nota">En bodega cuentan los rollos escaneados y el saldo sin QR. Los rollos que llegaron y no se han escaneado no cuentan.</p>
    </>
  );
}

function TablaTelas({ telas, conCompra = false }) {
  return (
    <table className="tabla-apilable">
      <thead>
        <tr>
          <th scope="col">Tela</th><th scope="col" className="num">Se gastó</th><th scope="col" className="num">Piden las órdenes abiertas</th><th scope="col" className="num">En bodega</th><th scope="col" className="num">En camino</th>
          {conCompra && <><th scope="col" className="num">Comprar</th><th scope="col" className="num">Última compra</th></>}
        </tr>
      </thead>
      <tbody>
        {telas.map((t) => (
          <tr key={t.clave}>
            <td data-label="Tela">{nombre(t)}</td>
            <td data-label="Se gastó" className="num">{guion(t.gastado, metros(t.gastado))}</td>
            <td data-label="Piden las órdenes abiertas" className="num">{guion(t.piden, metros(t.piden))}{t.ops.length > 0 && <div className="nota">OP {[...new Set(t.ops)].slice(0, 4).join(', ')}{new Set(t.ops).size > 4 ? '…' : ''}</div>}</td>
            <td data-label="En bodega" className="num">{metros(t.bodega)}</td>
            <td data-label="En camino" className="num">{guion(t.porLlegar, metros(t.porLlegar))}</td>
            {conCompra && (
              <>
                <td data-label="Comprar" className="num"><strong>{metros(t.comprar)}</strong></td>
                <td data-label="Última compra" className="num">{t.precio === null ? '—' : `${formatoMoneda(t.precio)} / m`}</td>
              </>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
