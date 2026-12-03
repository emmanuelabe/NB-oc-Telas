import { loginAction } from '@/modules/usuarios/actions';
import LoginForm from './LoginForm';

export const metadata = { title: 'Ingresar · Nauty Blue' };

export default function LoginPage() {
  return (
    <div className="login">
      <div className="tarjeta">
        <img src="/marca/logo-cuadrado.png" alt="Nauty Blue" className="logo-login" />
        <p style={{ textAlign: 'center', color: 'var(--gris)', marginTop: 0 }}>Órdenes de compra de telas</p>
        <LoginForm accionLogin={loginAction} />
      </div>
    </div>
  );
}
