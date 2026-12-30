import Link from 'next/link';
import { requerirRol } from '@/lib/auth';
import { listarProveedores } from '@/modules/proveedores/service';
import { crearProveedorAction, cambiarActivoProveedorAction } from '@/modules/proveedores/actions';
import ProveedorForm from './ProveedorForm';

export const metadata = { title: 'Proveedores · Nauty Blue' };

export default async function ProveedoresPage() {
  await requerirRol('ADMIN', 'USUARIO');
  const proveedores = await listarProveedores();

  return (
    <>
      <h1>Proveedores</h1>
      <p className="ayuda">Registra aquí a quienes les compras tela. Cada proveedor necesita al menos un teléfono o un correo.</p>

      <div className="tarjeta">
        <h2>Nuevo proveedor</h2>
        <ProveedorForm accion={crearProveedorAction} textoBoton="Crear proveedor" />
      </div>

      <div className="tarjeta tabla-contenedor" style={{ padding: 0 }}>
        {proveedores.length === 0 ? (
          <p className="vacio">Aún no hay proveedores. Crea el primero con el formulario de arriba.</p>
        ) : (
          <table className="tabla-apilable">
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Prefijo OC</th>
                <th>Teléfono</th>
                <th>Correo</th>
                <th>Estado</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {proveedores.map((p) => (
                <tr key={p.id}>
                  <td data-label="Nombre" className="celda-nombre"><strong>{p.nombre}</strong></td>
                  <td data-label="Prefijo OC"><span className="etiqueta hoy">{p.prefijo}</span></td>
                  <td data-label="Teléfono">{p.telefono ?? '—'}</td>
                  <td data-label="Correo">{p.correo ?? '—'}</td>
                  <td data-label="Estado">
                    <span className={`etiqueta ${p.activo ? 'activo' : 'inactivo'}`}>{p.activo ? 'Activo' : 'Inactivo'}</span>
                  </td>
                  <td className="celda-botones" style={{ display: 'flex', gap: '.5rem', justifyContent: 'flex-end' }}>
                    <Link href={`/proveedores/${p.id}`} className="boton secundario pequeno">Editar</Link>
                    <form action={cambiarActivoProveedorAction}>
                      <input type="hidden" name="id" value={p.id} />
                      <input type="hidden" name="activo" value={String(!p.activo)} />
                      <button type="submit" className={`pequeno ${p.activo ? 'peligro' : 'secundario'}`}>
                        {p.activo ? 'Desactivar' : 'Activar'}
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
