import Link from 'next/link';
import { listarTelas } from '@/modules/telas/service';

export const metadata = { title: 'Telas · Nauty Blue' };

export default async function TelasPage({ searchParams }) {
  const sp = await searchParams;
  const busqueda = typeof sp.q === 'string' ? sp.q : '';
  const telas = await listarTelas({ busqueda });

  return (
    <>
      <div className="encabezado">
        <h1>Telas</h1>
        <form method="get" className="filtros">
          <div className="campo">
            <input name="q" defaultValue={busqueda} placeholder="Buscar referencia o nombre" aria-label="Buscar tela" />
          </div>
          <button type="submit">Buscar</button>
        </form>
      </div>
      <p style={{ color: 'var(--gris)', marginTop: 0 }}>
        Las telas se crean automáticamente al registrar una orden de compra con una referencia nueva.
      </p>

      {telas.length === 0 ? (
        <div className="tarjeta vacio">
          <p>No hay telas{busqueda ? ' con esa búsqueda' : ' registradas'}.</p>
          {!busqueda && <Link href="/ordenes/nueva" className="boton">Crear una orden de compra</Link>}
        </div>
      ) : (
        <div className="galeria">
          {telas.map((t) => (
            <div className="tarjeta" key={t.id}>
              {t.fotoUrl ? <img src={t.fotoUrl} alt={t.nombre} /> : <div className="sin-foto">Sin foto</div>}
              <div style={{ marginTop: '.5rem' }}>
                <strong>{t.referencia}</strong>
                <div>{t.nombre}</div>
                <Link href={`/ordenes?referencia=${encodeURIComponent(t.referencia)}`} style={{ fontSize: '.85rem' }}>
                  Ver órdenes →
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
