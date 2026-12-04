import { requerirAdmin } from '@/lib/auth';
import { listarUsuarios } from '@/modules/usuarios/service';
import { crearUsuarioAction, cambiarActivoUsuarioAction, restablecerPasswordAction } from '@/modules/usuarios/actions';
import { ROLES } from '@/lib/formato';
import UsuarioForm from './UsuarioForm';
import RestablecerPassword from './RestablecerPassword';

export const metadata = { title: 'Usuarios · Nauty Blue' };

export default async function UsuariosPage() {
  const sesion = await requerirAdmin();
  const usuarios = await listarUsuarios();

  return (
    <>
      <h1>Usuarios</h1>
      <p className="ayuda">Crea las cuentas de quienes usan el sistema. <strong>Compras</strong> crea órdenes, <strong>Verificador</strong> recibe los pedidos y <strong>Administrador</strong> puede hacer todo. Si alguien olvida su contraseña, usa <strong>Restablecer contraseña</strong>: le das una temporal y al entrar tendrá que crear la suya.</p>
      <div className="tarjeta">
        <h2>Nuevo usuario</h2>
        <UsuarioForm accion={crearUsuarioAction} />
      </div>

      <div className="tarjeta tabla-contenedor" style={{ padding: 0 }}>
        <table>
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Correo</th>
              <th>Rol</th>
              <th>Estado</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {usuarios.map((u) => (
              <tr key={u.id}>
                <td>{u.nombre}</td>
                <td>{u.email}</td>
                <td>{ROLES[u.rol] ?? u.rol}</td>
                <td>
                  <span className={`etiqueta ${u.activo ? 'activo' : 'inactivo'}`}>{u.activo ? 'Activo' : 'Inactivo'}</span>
                  {u.debeCambiarPassword && <div className="nota">Con contraseña temporal</div>}
                </td>
                <td style={{ textAlign: 'right' }}>
                  {u.id !== sesion.id && (
                    <div className="acciones-usuario">
                    <RestablecerPassword accion={restablecerPasswordAction.bind(null, u.id)} nombre={u.nombre} />
                    <form action={cambiarActivoUsuarioAction}>
                      <input type="hidden" name="id" value={u.id} />
                      <input type="hidden" name="activo" value={String(!u.activo)} />
                      <button type="submit" className={`pequeno ${u.activo ? 'peligro' : 'secundario'}`}>
                        {u.activo ? 'Desactivar' : 'Activar'}
                      </button>
                    </form>
                    </div>
                  )}
                  {u.id === sesion.id && <a href="/cambiar-contrasena" className="nota">Es tu cuenta · Cambiar contraseña</a>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
