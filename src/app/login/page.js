import { loginAction } from '@/modules/usuarios/actions';
import LoginForm from './LoginForm';
import LogoAnimado from '@/components/LogoAnimado';

export const metadata = { title: 'Ingresar · Nauty Blue' };

export default function LoginPage() {
  return (
    <div className="login">
      <div className="tarjeta">
        <div className="logo-login">
          <LogoAnimado />
        </div>
        <p style={{ textAlign: 'center', color: 'var(--gris)', marginTop: 0 }}>Órdenes de compra de telas</p>
        <LoginForm accionLogin={loginAction} />
      </div>
    </div>
  );
}
