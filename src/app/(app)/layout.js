import Link from 'next/link';
import { requerirSesion } from '@/lib/auth';
import { logoutAction } from '@/modules/usuarios/actions';
import MenuPrincipal from '@/components/MenuPrincipal';

// Los datos siempre se leen en vivo desde la base de datos.
export const dynamic = 'force-dynamic';

// Todas las páginas dentro de (app) requieren sesión iniciada.
export default async function AppLayout({ children }) {
  const sesion = await requerirSesion();

  // Enlaces del menú según el rol.
  const enlaces = [];
  if (sesion.rol !== 'VERIFICADOR') {
    enlaces.push(
      { href: '/pedidos', texto: 'Pedidos' },
      { href: '/ordenes', texto: 'Órdenes de compra' },
      { href: '/ordenes/nueva', texto: '+ Nueva OC' },
      { href: '/proveedores', texto: 'Proveedores' },
      { href: '/telas', texto: 'Telas' },
    );
  }
  if (sesion.rol === 'VERIFICADOR' || sesion.rol === 'ADMIN') enlaces.push({ href: '/recepcion', texto: 'Pedidos por llegar' });
  enlaces.push({ href: '/devoluciones', texto: 'Devoluciones' });
  if (sesion.rol === 'ADMIN') enlaces.push({ href: '/usuarios', texto: 'Usuarios' });

  return (
    <>
      <header className="barra">
        <Link href="/" className="marca" aria-label="Inicio">
          <img src="/marca/logo.png" alt="Nauty Blue" />
        </Link>
        <MenuPrincipal enlaces={enlaces} />
        <div className="usuario">
          <span>Hola, <strong>{sesion.nombre}</strong></span>
          <form action={logoutAction}>
            <button type="submit" className="pequeno">Salir</button>
          </form>
        </div>
      </header>
      <main>{children}</main>
    </>
  );
}
