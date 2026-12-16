import Link from 'next/link';
import { requerirRol } from '@/lib/auth';
import { ultimasSolicitudes, contarSolicitudes } from '@/modules/etiquetas/historial';
import ListaSolicitudes from './ListaSolicitudes';

export const metadata = { title: 'Impresiones · Nauty Blue' };

const FILTROS = [
  { clave: 'todas', titulo: 'Todas', estados: null },
  { clave: 'pendientes', titulo: 'Pendientes', estados: ['PENDIENTE', 'IMPRIMIENDO'] },
  { clave: 'impresas', titulo: 'Impresas', estados: ['IMPRESA'] },
  { clave: 'errores', titulo: 'Errores', estados: ['ERROR'] },
];

/**
 * Solicitudes de impresión de etiquetas de rollos. Se piden desde cualquier celular o PC
 * (botón Imprimir → Brother) y el computador que tiene la Brother las imprime solo, en orden.
 * Aquí queda todo: quién pidió, cuándo, desde qué equipo, qué rollos y los errores con su motivo.
 */
export default async function ImpresionesPage({ searchParams }) {
  await requerirRol('ADMIN', 'USUARIO', 'VERIFICADOR');
  const { estado } = await searchParams;
  const filtro = FILTROS.find((f) => f.clave === estado) ?? FILTROS[0];
  const [solicitudes, cuenta] = await Promise.all([ultimasSolicitudes({ estados: filtro.estados }), contarSolicitudes()]);
  const cantidad = {
    todas: Object.values(cuenta).reduce((a, b) => a + b, 0),
    pendientes: cuenta.PENDIENTE + cuenta.IMPRIMIENDO,
    impresas: cuenta.IMPRESA,
    errores: cuenta.ERROR,
  };

  return (
    <>
      <div className="encabezado">
        <h1>Solicitudes de impresión</h1>
      </div>
      <p className="ayuda">
        Las etiquetas de los rollos se pueden pedir desde cualquier celular o computador (botón <strong>Imprimir → Brother</strong>).
        La solicitud llega al computador que tiene la Brother y sale sola, en orden de llegada. Si no se pudo imprimir
        (sin papel, apagada, sin cable…), queda en <strong>Errores</strong> con el motivo y se puede reintentar.
      </p>
      <nav className="pestanas" aria-label="Filtrar solicitudes">
        {FILTROS.map((f) => (
          <Link
            key={f.clave}
            href={f.clave === 'todas' ? '/impresiones' : `/impresiones?estado=${f.clave}`}
            className={`pestana${f.clave === filtro.clave ? ' activa' : ''}`}
            aria-current={f.clave === filtro.clave ? 'page' : undefined}
          >
            <span className="titulo">{f.titulo}</span>
            <span className="cantidad">{cantidad[f.clave]}</span>
          </Link>
        ))}
      </nav>
      <ListaSolicitudes solicitudes={solicitudes} enCola={cantidad.pendientes > 0} vacio={filtro.clave === 'todas' ? 'Todavía no se han pedido impresiones.' : `No hay solicitudes en "${filtro.titulo}".`} />
    </>
  );
}
