import Link from 'next/link';
import { requerirSesion } from '@/lib/auth';
import { logoutAction } from '@/modules/usuarios/actions';
import { Suspense } from 'react';
import MenuPrincipal from '@/components/MenuPrincipal';
import LogoAnimado from '@/components/LogoAnimado';
import AvisoClaveCambiada from '@/components/AvisoClaveCambiada';
import VisorFotos from '@/components/VisorFotos';

// Los datos siempre se leen en vivo desde la base de datos.
export const dynamic = 'force-dynamic';

// Todas las páginas dentro de (app) requieren sesión iniciada.
export default async function AppLayout({ children }) {
  const sesion = await requerirSesion();

  // Menú organizado por grupos según el rol.
  const { rol } = sesion;
  const grupos = [];
  // Con contraseña temporal no se muestra el menú: primero debe cambiarla.
  const conMenu = !sesion.cambiar;
  if (rol !== 'VERIFICADOR') {
    grupos.push({
      titulo: 'Compras',
      enlaces: [
        { href: '/pedidos', texto: 'Pedidos' },
        { href: '/ordenes', texto: 'Órdenes de compra' },
        { href: '/ordenes/nueva', texto: 'Nueva OC' },
      ],
    });
  }
  grupos.push({
    titulo: 'Recepción',
    enlaces: [
      ...(rol === 'VERIFICADOR' || rol === 'ADMIN' ? [{ href: '/recepcion', texto: 'Pedidos por llegar' }] : []),
      { href: '/devoluciones', texto: 'Devoluciones' },
      // El verificador no ve Catálogos: aquí consulta las telas y usa el escáner.
      ...(rol === 'VERIFICADOR' ? [{ href: '/telas', texto: 'Telas' }] : []),
    ],
  });
  if (rol !== 'VERIFICADOR') {
    grupos.push({
      titulo: 'Catálogos',
      enlaces: [
        { href: '/proveedores', texto: 'Proveedores' },
        { href: '/telas', texto: 'Telas' },
      ],
    });
  }
  if (rol === 'ADMIN') grupos.push({ titulo: 'Administración', enlaces: [{ href: '/usuarios', texto: 'Usuarios' }] });

  return (
    <>
      <header className="barra">
        {/* Fila 1: logo y usuario */}
        <div className="barra-fila">
          <Link href="/" className="marca" aria-label="Inicio">
            <LogoAnimado />
          </Link>
          <div className="usuario">
            <span>Hola, <strong>{sesion.nombre}</strong></span>
            <form action={logoutAction}>
              <button type="submit" className="pequeno">Salir</button>
            </form>
          </div>
        </div>
        {/* Fila 2: menú por grupos */}
        {conMenu && <MenuPrincipal grupos={grupos} />}
      </header>
      <main>
        <Suspense fallback={null}>
          <AvisoClaveCambiada />
        </Suspense>
        {children}
        <VisorFotos />
      </main>
    </>
  );
}
