import Link from 'next/link';
import { requerirRol } from '@/lib/auth';
import { crearOrdenTrabajoAction } from '@/modules/ordenes-trabajo/actions';
import OrdenTrabajoForm from '../OrdenTrabajoForm';

export const metadata = { title: 'Nueva orden de trabajo · Nauty Blue' };

export default async function NuevaOrdenTrabajoPage() {
  // Crear una orden de trabajo a mano solo lo hace el administrador.
  await requerirRol('ADMIN');
  return (
    <>
      <div className="encabezado">
        <h1>Nueva orden de trabajo</h1>
        <Link href="/corte/trabajo">← Volver</Link>
      </div>
      <p className="ayuda">
        Copia aquí la ficha técnica que manda Diseño. Queda como <strong>pendiente</strong> hasta que el encargado de cortes la inicie.
      </p>
      <OrdenTrabajoForm guardar={crearOrdenTrabajoAction} verPrecios />
    </>
  );
}
