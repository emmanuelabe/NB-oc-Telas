import Link from 'next/link';
import { requerirSesion } from '@/lib/auth';
import { logoutAction } from '@/modules/usuarios/actions';

// Los datos siempre se leen en vivo desde la base de datos.
export const dynamic = 'force-dynamic';

// Todas las páginas dentro de (app) requieren sesión iniciada.
export default async function AppLayout({ children }) {
  const sesion = await requerirSesion();

  return (
    <>
      <header className="barra">
        <Link href="/" className="marca" aria-label="Inicio">
          <img src="/marca/logo.png" alt="Nauty Blue" />
        </Link>
        <nav>
          {sesion.rol !== 'VERIFICADOR' && (
            <>
              <Link href="/ordenes">Órdenes de compra</Link>
              <Link href="/ordenes/nueva">Nueva OC</Link>
              <Link href="/proveedores">Proveedores</Link>
              <Link href="/telas">Telas</Link>
            </>
          )}
          {(sesion.rol === 'VERIFICADOR' || sesion.rol === 'ADMIN') && <Link href="/recepcion">Pedidos por llegar</Link>}
          <Link href="/devoluciones">Devoluciones</Link>
          {sesion.rol === 'ADMIN' && <Link href="/usuarios">Usuarios</Link>}
        </nav>
        <div className="usuario">
          <span>{sesion.nombre}</span>
          <form action={logoutAction}>
            <button type="submit" className="pequeno">Salir</button>
          </form>
        </div>
      </header>
      <main>{children}</main>
    </>
  );
}
