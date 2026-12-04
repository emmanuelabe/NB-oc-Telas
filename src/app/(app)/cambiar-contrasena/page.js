import { requerirSesion } from '@/lib/auth';
import { cambiarPasswordAction } from '@/modules/usuarios/actions';
import CambiarContrasenaForm from './CambiarContrasenaForm';

export const metadata = { title: 'Cambiar contraseña · Nauty Blue' };

export default async function CambiarContrasenaPage() {
  const sesion = await requerirSesion();

  return (
    <div style={{ maxWidth: 460 }}>
      <h1>Cambiar contraseña</h1>
      {sesion.cambiar ? (
        <div className="alerta aviso">
          <strong>Tienes una contraseña temporal.</strong> Antes de continuar, crea tu propia contraseña.
          Nadie más la conocerá, ni siquiera el administrador.
        </div>
      ) : (
        <p className="ayuda">Escribe tu contraseña actual y luego la nueva dos veces.</p>
      )}
      <div className="tarjeta">
        <CambiarContrasenaForm accion={cambiarPasswordAction} temporal={sesion.cambiar} />
      </div>
    </div>
  );
}
