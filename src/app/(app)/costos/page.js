import Link from 'next/link';
import { requerirAdmin } from '@/lib/auth';
import { formatoFechaHora, formatoMoneda } from '@/lib/formato';
import { ESTADOS_CONFECCION } from '@/lib/confeccion';
import { AREAS, enPesos, valorMinuto } from '@/lib/costos';
import { leerParametros, listarCostos } from '@/modules/costos/service';

export const metadata = { title: 'Hojas de costos · Nauty Blue' };

/** Hojas de costos: una por cada referencia que ya salió de Corte. */
export default async function CostosPage({ searchParams }) {
  await requerirAdmin();
  const sp = await searchParams;
  const busqueda = typeof sp?.q === 'string' ? sp.q.trim().slice(0, 60) : '';
  const [lista, parametros] = await Promise.all([listarCostos({ busqueda }), leerParametros()]);
  const minutos = Object.entries(AREAS).map(([a, nombre]) => ({ nombre, ...valorMinuto(parametros, a) }));
  return (
    <>
      <h1>Hojas de costos</h1>
      <p className="ayuda">Cada referencia que sale de Corte tiene su hoja. Se llena sola con las telas, los insumos y los tiempos registrados.</p>
      <div className="tarjeta costos-minutos">
        {minutos.map((m) => (
          <div key={m.nombre}>
            <span>Minuto de {m.nombre}</span>
            <strong>{enPesos(m.total)}</strong>
            {m.faltan.length > 0 && <span className="etiqueta ficha-cambiada">Faltan datos</span>}
          </div>
        ))}
        <Link href="/costos/minuto" className="boton secundario">{minutos.some((m) => m.faltan.length) ? 'Completar los datos' : 'Ver el cálculo'}</Link>
      </div>
      <form className="tarjeta buscar-corte" role="search">
        <div className="buscar-principal" style={{ marginBottom: 0 }}>
          <label htmlFor="q-costos" className="sr-only">OP o referencia</label>
          <input id="q-costos" type="search" name="q" defaultValue={busqueda} placeholder="OP o referencia. Ej.: 11902 o 40348" autoComplete="off" />
          <button type="submit">Buscar</button>
        </div>
      </form>
      {lista.length === 0 ? (
        <p className="nota">{busqueda ? `No hay referencias con “${busqueda}”.` : 'Todavía no hay referencias que hayan salido de Corte.'} {busqueda && <Link href="/costos">Ver todas</Link>}</p>
      ) : (
        <div className="tarjeta" style={{ padding: 0 }}>
          <table className="tabla-apilable">
            <thead><tr><th>OP</th><th>Referencia</th><th>Descripción</th><th>Confección</th><th className="num">Costo por prenda</th><th>Hoja de costos</th><th></th></tr></thead>
            <tbody>
              {lista.map((o) => (
                <tr key={o.id}>
                  <td data-label="OP"><strong>{o.op}</strong></td>
                  <td data-label="Referencia">{o.referencia}</td>
                  <td data-label="Descripción">{o.descripcion || '—'}</td>
                  <td data-label="Confección">{ESTADOS_CONFECCION[o.confeccion]}</td>
                  <td data-label="Costo por prenda" className="num">{o.hoja ? <strong>{formatoMoneda(o.hoja.costoPrenda)}</strong> : '—'}</td>
                  <td data-label="Hoja de costos">
                    <span className={`etiqueta ${!o.hoja ? 'inactivo' : o.hoja.completa ? 'activo' : 'PENDIENTE'}`}>{!o.hoja ? 'Sin guardar' : o.hoja.completa ? 'Completa' : 'Le faltan datos'}</span>
                    {o.hoja && <div className="nota">{formatoFechaHora(o.hoja.actualizadoEn)}</div>}
                  </td>
                  <td className="celda-accion"><Link href={`/costos/${o.id}`} className="boton pequeno">Abrir</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
