import { requerirSesion } from '@/lib/auth';
import { logoutAction } from '@/modules/usuarios/actions';
import { Suspense } from 'react';
import MenuPrincipal, { Migas } from '@/components/MenuPrincipal';
import AvisoClaveCambiada from '@/components/AvisoClaveCambiada';
import VisorFotos from '@/components/VisorFotos';
import { ROLES } from '@/lib/formato';
import { clasesFuentes } from '@/lib/fuentes';
import { contarPorCerrar } from '@/modules/salidas-rollo/service';
import './interior.css';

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
  if (rol !== 'VERIFICADOR' && rol !== 'CORTE') {
    grupos.push({
      titulo: 'Compras',
      enlaces: [
        { href: '/pedidos', texto: 'Pedidos' },
        { href: '/ordenes', texto: 'Órdenes de compra' },
        { href: '/ordenes/nueva', texto: 'Nueva OC' },
        { href: '/reportes/llegadas', texto: 'Reporte de llegadas' },
      ],
    });
  }
  if (rol !== 'CORTE') grupos.push({
    titulo: 'Recepción',
    enlaces: [
      ...(rol === 'VERIFICADOR' || rol === 'ADMIN' ? [{ href: '/recepcion', texto: 'Pedidos por llegar' }] : []),
      { href: '/devoluciones', texto: 'Devoluciones' },
      // El verificador no ve Catálogos: aquí consulta las telas y usa el escáner.
      ...(rol === 'VERIFICADOR' ? [{ href: '/telas', texto: 'Inventario Telas' }] : []),
    ],
  });
  if (rol !== 'VERIFICADOR' && rol !== 'CORTE') {
    grupos.push({
      titulo: 'Catálogos',
      enlaces: [
        { href: '/proveedores', texto: 'Proveedores' },
        { href: '/telas', texto: 'Inventario Telas' },
      ],
    });
  }
  if (rol === 'ADMIN') grupos.push({ titulo: 'Administración', enlaces: [{ href: '/usuarios', texto: 'Usuarios' }] });

  // La aplicación se divide en secciones. El administrador entra a todas; cada sección tiene su menú.
  const secciones = [];
  if (grupos.length) secciones.push({ clave: 'entrada', titulo: 'Entrada de telas', inicio: grupos[0].enlaces[0].href, grupos });
  if (rol === 'ADMIN' || rol === 'CORTE') {
    // Rollos que salieron de bodega y falta anotar cuánto se usó: se avisan en el menú.
    const porCerrar = conMenu ? await contarPorCerrar() : 0;
    secciones.push({
      clave: 'corte',
      titulo: 'Corte',
      inicio: '/corte/ordenes',
      prefijos: ['/corte'],
      grupos: [
        {
          titulo: 'Corte',
          enlaces: [
            { href: '/corte/ordenes', texto: 'Órdenes de corte' },
            { href: '/corte/rollos', texto: 'Rollos en corte', aviso: porCerrar },
            { href: '/corte/ordenes/nueva', texto: 'Nueva orden' },
          ],
        },
        { titulo: 'Personal', enlaces: [{ href: '/corte/cortadores', texto: 'Cortadores' }] },
      ],
    });
  }

  return (
    <div className={`app ${clasesFuentes}`}>
      {/* Barra rosada a la izquierda (en el celular, franja arriba y menú que se desliza) */}
      <MenuPrincipal
        secciones={secciones}
        conMenu={conMenu}
        usuario={{ nombre: sesion.nombre, rol: ROLES[rol] ?? rol }}
        accionSalir={logoutAction}
      />
      <main className="app-principal">
        <div className="app-pagina">
          {conMenu && <Migas secciones={secciones} />}
          <Suspense fallback={null}>
            <AvisoClaveCambiada />
          </Suspense>
          {children}
        </div>
        <VisorFotos />
      </main>
    </div>
  );
}
