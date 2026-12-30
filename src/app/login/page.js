import { loginAction } from '@/modules/usuarios/actions';
import LoginForm from './LoginForm';
import LogoAnimado from '@/components/LogoAnimado';
import RollosTela from './RollosTela';
import PanelInteractivo from './PanelInteractivo';
import { clasesFuentes } from '@/lib/fuentes';

export const metadata = { title: 'Ingresar · Nauty Blue' };

const PASOS = ['Llegada de telas', 'Verificación', 'Corte'];

export default async function LoginPage({ searchParams }) {
  const fuera = Boolean((await searchParams)?.fuera);
  return (
    <div className={`login ${clasesFuentes}`}>
      <PanelInteractivo>
        {/* Rollos y tela que cae: llenan el panel, detrás del texto. */}
        <RollosTela />
        {/* Esquinas de visor de cámara. */}
        <div className="login-marco" aria-hidden="true">
          <span /><span /><span /><span />
        </div>
        <div className="login-cabeza">
          <LogoAnimado />
        </div>
        {/* Espacio flexible entre el logo y el texto, a la medida de la pantalla. */}
        <div className="login-relleno" />
        <div className="login-historia">
          <p className="login-etiqueta">Dumesa S.A. · Nauty Blue · Desde 1992</p>
          <h1>
            <span className="login-renglon">Del rollo</span> <span className="login-renglon">a la prenda.</span>
          </h1>
          <p>Llegada de telas, verificación y corte, paso a paso y en un solo sistema.</p>
        </div>
        <ol className="login-pasos">
          {PASOS.map((paso, i) => (
            <li key={paso}>
              <span>{String(i + 1).padStart(2, '0')}</span>
              {paso}
            </li>
          ))}
        </ol>
      </PanelInteractivo>

      <section className="login-acceso">
        <div className="login-caja">
          <p className="login-etiqueta">Acceso</p>
          <h2>Inicia sesión</h2>
          <p className="login-intro">Usa el correo y la contraseña que te dio el administrador.</p>
          {fuera && <div className="alerta aviso" role="status">Tu sesión se cerró. Ingresa otra vez; si no te deja, habla con el administrador.</div>}
          <LoginForm accionLogin={loginAction} />
          <div className="login-notas">
            <p>¿Olvidaste tu contraseña? El administrador te puede crear otra en Usuarios, con el botón Restablecer.</p>
            <p>¿Es tu primera vez? Al entrar, el sistema te pedirá cambiar la contraseña inicial.</p>
          </div>
        </div>
      </section>
    </div>
  );
}
