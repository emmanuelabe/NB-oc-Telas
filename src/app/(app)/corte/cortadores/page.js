import Link from 'next/link';
import { requerirRol } from '@/lib/auth';
import { listarCortadores } from '@/modules/cortadores/service';
import { crearCortadorAction, cambiarActivoCortadorAction } from '@/modules/cortadores/actions';
import CortadorForm from './CortadorForm';

export const metadata = { title: 'Cortadores · Nauty Blue' };

export default async function CortadoresPage() {
  await requerirRol('ADMIN', 'CORTE');
  const cortadores = await listarCortadores();
  const activos = cortadores.filter((c) => c.activo).length;

  return (
    <>
      <h1>Cortadores</h1>
      <p className="ayuda">Registra aquí a las personas del área de corte con su nombre, cargo y documento de identidad.</p>

      <div className="tarjeta">
        <h2>Nuevo cortador</h2>
        <CortadorForm accion={crearCortadorAction} textoBoton="Registrar cortador" />
      </div>

      <div className="tarjeta tabla-contenedor" style={{ padding: 0 }}>
        {cortadores.length === 0 ? (
          <p className="vacio">Aún no hay cortadores. Registra el primero con el formulario de arriba.</p>
        ) : (
          <table className="tabla-apilable">
            <caption className="nota" style={{ textAlign: 'left', padding: '.6rem .8rem' }}>
              {activos} activo{activos === 1 ? '' : 's'} de {cortadores.length}
            </caption>
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Cargo</th>
                <th>Documento</th>
                <th>Estado</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {cortadores.map((c) => (
                <tr key={c.id}>
                  <td data-label="Nombre" className="celda-titulo"><strong>{c.nombre}</strong></td>
                  <td data-label="Cargo">{c.cargo}</td>
                  <td data-label="Documento">{c.documento}</td>
                  <td data-label="Estado">
                    <span className={`etiqueta ${c.activo ? 'activo' : 'inactivo'}`}>{c.activo ? 'Activo' : 'Inactivo'}</span>
                  </td>
                  <td className="celda-botones" style={{ display: 'flex', gap: '.5rem', justifyContent: 'flex-end' }}>
                    <Link href={`/corte/tiempos/persona?id=${c.id}`} className="boton secundario pequeno">Tiempos</Link>
                    <Link href={`/corte/cortadores/${c.id}`} className="boton secundario pequeno">Editar</Link>
                    <form action={cambiarActivoCortadorAction}>
                      <input type="hidden" name="id" value={c.id} />
                      <input type="hidden" name="activo" value={String(!c.activo)} />
                      <button type="submit" className={`pequeno ${c.activo ? 'peligro' : 'secundario'}`}>
                        {c.activo ? 'Desactivar' : 'Activar'}
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
