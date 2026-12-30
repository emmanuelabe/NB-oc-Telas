import { requerirRol } from '@/lib/auth';
import { TEJIDOS } from '@/lib/confeccion';
import { listarCategorias, listarProcesos } from '@/modules/confeccion/service';
import Lista from './Lista';

export const metadata = { title: 'Categorías y procesos · Nauty Blue' };

/** Categorías de prendas de cada tejido y procesos que hacen las operarias. */
export default async function CategoriasPage() {
  await requerirRol('ADMIN', 'CONFECCION');
  const [categorias, procesos] = await Promise.all([listarCategorias(), listarProcesos()]);
  return (
    <>
      <h1>Categorías y procesos</h1>
      <p className="ayuda">Las categorías de prendas de cada tejido y los procesos que hacen las operarias. Lo que desactives ya no sale para escoger, pero se conserva en lo registrado.</p>
      <div className="conf-listas">
        {Object.entries(TEJIDOS).map(([tejido, nombre]) => (
          <Lista key={tejido} titulo={nombre} tipo="categoria" tejido={tejido}
            filas={categorias.filter((c) => c.tejido === tejido).map((c) => ({ id: c.id, nombre: c.nombre, activo: c.activa, usos: c._count.ordenes }))} />
        ))}
        <Lista titulo="Procesos" tipo="proceso"
          filas={procesos.map((p) => ({ id: p.id, nombre: p.nombre, activo: p.activo, usos: p._count.sesiones, filaCosto: p.filaCosto }))} />
      </div>
    </>
  );
}
