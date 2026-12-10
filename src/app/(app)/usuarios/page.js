import { requerirAdmin } from '@/lib/auth';
import { listarUsuarios } from '@/modules/usuarios/service';
import { crearUsuarioAction, cambiarActivoUsuarioAction, restablecerPasswordAction } from '@/modules/usuarios/actions';
import { ROLES } from '@/lib/formato';
import UsuarioForm from './UsuarioForm';
import RestablecerPassword from './RestablecerPassword';

export const metadata = { title: 'Usuarios · Nauty Blue' };

/** "Compras 1" -> "C1"; "Administrador" -> "AD". */
function iniciales(nombre = '') {
  const p = nombre.trim().split(/\s+/).filter(Boolean);
  if (p.length === 0) return '?';
  return (p.length === 1 ? p[0].slice(0, 2) : p[0][0] + p[1][0]).toUpperCase();
}

export default async function UsuariosPage() {
  const sesion = await requerirAdmin();
  const usuarios = await listarUsuarios();
  const activos = usuarios.filter((u) => u.activo).length;
  const inactivos = usuarios.length - activos;

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Usuarios</h1>
          <p className="ayuda" style={{ margin: 0, maxWidth: '40rem' }}>
            Las cuentas de quienes usan el sistema. Cada rol ve solo su parte. Si alguien olvida su contraseña, usa
            Restablecer: le das una temporal y al entrar tendrá que crear la suya.
          </p>
        </div>
      </div>

      <div className="usuarios-rejilla">
        <section className="panel" aria-labelledby="titulo-cuentas">
          <div className="panel-cabeza">
            <h2 id="titulo-cuentas">{usuarios.length} {usuarios.length === 1 ? 'cuenta' : 'cuentas'}</h2>
            <p>
              {activos} {activos === 1 ? 'activa' : 'activas'}
              {inactivos > 0 && `, ${inactivos} ${inactivos === 1 ? 'desactivada' : 'desactivadas'}`}
            </p>
          </div>
          <div className="tabla-contenedor">
            <table className="tabla-usuarios tabla-apilable">
              <thead>
                <tr>
                  <th scope="col">Persona</th>
                  <th scope="col">Rol</th>
                  <th scope="col" style={{ textAlign: 'right' }}>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {usuarios.map((u) => (
                  <tr key={u.id}>
                    <th scope="row" className="celda-titulo">
                      <div className={`persona${u.activo ? '' : ' persona-inactiva'}`}>
                        <span className={`avatar ${u.activo ? `rol-${u.rol}` : 'rol-inactivo'}`} aria-hidden="true">{iniciales(u.nombre)}</span>
                        <div style={{ minWidth: 0 }}>
                          <strong>{u.nombre}</strong>
                          {!u.activo && <span className="chip-rol rol-inactivo" style={{ marginLeft: '.5rem' }}>Desactivado</span>}
                          <span className="sub">{u.email}</span>
                          {u.debeCambiarPassword && <span className="nota">Con contraseña temporal</span>}
                        </div>
                      </div>
                    </th>
                    <td data-label="Rol">
                      <span className={`chip-rol ${u.activo ? `rol-${u.rol}` : 'rol-inactivo'}`}>{ROLES[u.rol] ?? u.rol}</span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      {u.id !== sesion.id ? (
                        <div className="acciones-usuario">
                          {u.activo && <RestablecerPassword accion={restablecerPasswordAction.bind(null, u.id)} nombre={u.nombre} />}
                          <form action={cambiarActivoUsuarioAction}>
                            <input type="hidden" name="id" value={u.id} />
                            <input type="hidden" name="activo" value={String(!u.activo)} />
                            <button type="submit" className={`pequeno ${u.activo ? 'peligro' : 'secundario'}`}>
                              {u.activo ? 'Desactivar' : 'Activar'}
                            </button>
                          </form>
                        </div>
                      ) : (
                        <div className="acciones-usuario" style={{ alignItems: 'center' }}>
                          <span className="nota">Es tu cuenta</span>
                          <a href="/cambiar-contrasena">Cambiar contraseña</a>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <UsuarioForm accion={crearUsuarioAction} />
      </div>
    </>
  );
}
