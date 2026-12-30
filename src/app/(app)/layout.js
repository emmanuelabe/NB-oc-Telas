import { requerirSesion } from '@/lib/auth';
import { logoutAction } from '@/modules/usuarios/actions';
import { Suspense } from 'react';
import MenuPrincipal, { Migas } from '@/components/MenuPrincipal';
import AvisoClaveCambiada from '@/components/AvisoClaveCambiada';
import VisorFotos from '@/components/VisorFotos';
import { ROLES } from '@/lib/formato';
import { clasesFuentes } from '@/lib/fuentes';
import { contarPendientesTrabajo, contadoresActivos } from '@/modules/ordenes-trabajo/service';
import { cookies } from 'next/headers';
import { contarErroresRecientes, COOKIE_IMPRESIONES_VISTAS } from '@/modules/etiquetas/historial';
import { textoSalida } from '@/lib/jornada';
import AvisoContadores from '@/components/AvisoContadores';
import AvisoFichasNuevas from '@/components/AvisoFichasNuevas';
import { contarPorConfeccionar } from '@/modules/confeccion/service';
import { fichasNuevas } from '@/modules/fichas-nuevas/service';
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
  // Corte y Confección solo tienen su sección; los demás ven Entrada de telas.
  const soloSuArea = rol === 'CORTE' || rol === 'CONFECCION';
  // Aviso de errores de impresión nuevos (se borra al abrir Impresiones).
  const vistas = (await cookies()).get(COOKIE_IMPRESIONES_VISTAS)?.value;
  const erroresImpresion = conMenu && !soloSuArea ? await contarErroresRecientes(vistas).catch(() => 0) : 0;
  if (rol !== 'VERIFICADOR' && !soloSuArea) {
    grupos.push({
      titulo: 'Compras',
      enlaces: [
        { href: '/pedidos', texto: 'Pedidos' },
        { href: '/ordenes', texto: 'Órdenes de compra' },
        { href: '/ordenes/nueva', texto: 'Nueva OC' },
        { href: '/ordenes/consumo', texto: 'Qué comprar' },
        { href: '/reportes/llegadas', texto: 'Reporte de llegadas' },
      ],
    });
  }
  if (!soloSuArea) grupos.push({
    titulo: 'Recepción',
    enlaces: [
      ...(rol === 'VERIFICADOR' || rol === 'ADMIN' ? [{ href: '/recepcion', texto: 'Pedidos por llegar' }] : []),
      { href: '/devoluciones', texto: 'Devoluciones' },
      // El verificador no ve Catálogos: aquí consulta las telas y usa el escáner.
      ...(rol === 'VERIFICADOR' ? [{ href: '/telas', texto: 'Inventario Telas' }] : []),
      // Solicitudes de impresión de etiquetas en la Brother (aviso: errores de las últimas 24 h).
      { href: '/impresiones', texto: 'Impresiones', aviso: erroresImpresion },
    ],
  });
  if (rol !== 'VERIFICADOR' && !soloSuArea) {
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
  let contadores = [];
  let nuevas = null; // fichas técnicas nuevas sin ver (solo el rol Cortes)
  if (grupos.length) secciones.push({ clave: 'entrada', titulo: 'Entrada de telas', inicio: grupos[0].enlaces[0].href, grupos });
  if (rol === 'ADMIN' || rol === 'CORTE') {
    // Órdenes de trabajo que Diseño montó y nadie ha iniciado: se avisan en el menú.
    // (Si la base aún no tiene las tablas de órdenes de trabajo, el aviso queda en 0 y el resto del menú sigue).
    // Contadores de la sala que están corriendo: se avisan arriba en todas las pantallas.
    // La hoja de corte ya no tiene menú propio: se llena desde cada orden de trabajo, al final de Tiqueteo.
    const [pendientesTrabajo, activos] = conMenu
      ? await Promise.all([contarPendientesTrabajo().catch(() => 0), contadoresActivos().catch(() => [])])
      : [0, []];
    contadores = activos;
    if (conMenu && rol === 'CORTE') nuevas = await fichasNuevas(sesion.id).catch(() => []);
    secciones.push({
      clave: 'corte',
      titulo: 'Corte',
      inicio: '/corte/trabajo',
      // El administrador de corte solo tiene esta sección: el inventario de telas también es parte de ella.
      prefijos: rol === 'CORTE' ? ['/corte', '/telas'] : ['/corte'],
      grupos: [
        {
          titulo: 'Sala de corte',
          enlaces: [
            { href: '/corte/trabajo', texto: 'Órdenes de trabajo', aviso: pendientesTrabajo },
            ...(rol === 'ADMIN' ? [{ href: '/corte/trabajo/nueva', texto: 'Nueva orden de trabajo' }] : []),
            { href: '/corte/fichas', texto: 'Buscar fichas técnicas' },
            { href: '/corte/tiempos', texto: 'Tiempos de corte' },
            { href: '/corte/reportes', texto: 'Reportes cortes' },
          ],
        },
        // Para consultar los rollos (sin cambiar nada); el administrador los ve en Entrada de telas.
        ...(rol === 'CORTE'
          ? [{ titulo: 'Inventario', enlaces: [{ href: '/telas', texto: 'Inventario de telas' }, { href: '/telas/escanear', texto: 'Información rollo' }] }]
          : []),
        { titulo: 'Personal', enlaces: [{ href: '/corte/cortadores', texto: 'Cortadores' }] },
      ],
    });
  }

  if (rol === 'ADMIN' || rol === 'CONFECCION') {
    const porConfeccionar = conMenu ? await contarPorConfeccionar().catch(() => 0) : 0;
    secciones.push({
      clave: 'confeccion',
      titulo: 'Confección',
      inicio: '/confeccion',
      prefijos: ['/confeccion'],
      grupos: [
        {
          titulo: 'Confección',
          enlaces: [
            { href: '/confeccion', texto: 'Referencias', aviso: porConfeccionar },
            { href: '/confeccion/categorias', texto: 'Categorías y procesos' },
          ],
        },
      ],
    });
  }
  if (rol === 'ADMIN') {
    secciones.push({
      clave: 'costos',
      titulo: 'Costos',
      inicio: '/costos',
      prefijos: ['/costos'],
      grupos: [
        {
          titulo: 'Costos',
          enlaces: [
            { href: '/costos', texto: 'Hojas de costos' },
            { href: '/costos/minuto', texto: 'Valor del minuto' },
          ],
        },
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
          {nuevas && <AvisoFichasNuevas inicial={nuevas} prefijos={secciones.find((x) => x.clave === 'corte')?.prefijos} />}
          {contadores.length > 0 && <AvisoContadores lista={contadores} ahoraServidor={Date.now()} salida={textoSalida()} />}
          <Suspense fallback={null}>
            <AvisoClaveCambiada />
          </Suspense>
          {children}
        </div>
        <VisorFotos puedeImprimir={conMenu && !soloSuArea} />
      </main>
    </div>
  );
}
