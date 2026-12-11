import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { requerirRol } from '@/lib/auth';
import { obtenerOrdenTrabajo } from '@/modules/ordenes-trabajo/service';
import { sinPrecios } from '@/lib/trabajo';
import { actualizarOrdenTrabajoAction } from '@/modules/ordenes-trabajo/actions';
import OrdenTrabajoForm from '../../OrdenTrabajoForm';

export const metadata = { title: 'Editar orden de trabajo · Nauty Blue' };

export default async function EditarOrdenTrabajoPage({ params }) {
  const sesion = await requerirRol('ADMIN', 'CORTE');
  const esAdmin = sesion.rol === 'ADMIN';
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const orden = await obtenerOrdenTrabajo(id);
  if (!orden) notFound();
  // Una orden cerrada ya no se edita.
  if (orden.estado === 'FINALIZADA' || orden.estado === 'ANULADA') redirect(`/corte/trabajo/${id}`);
  return (
    <>
      <div className="encabezado">
        <h1>Editar ficha · OP {orden.op}</h1>
        <Link href={`/corte/trabajo/${id}`}>← Volver</Link>
      </div>
      {/* Los precios de las telas solo los ve el administrador. */}
      <OrdenTrabajoForm
        inicial={esAdmin ? orden : sinPrecios(orden)}
        guardar={actualizarOrdenTrabajoAction.bind(null, id)}
        textoBoton="Guardar cambios"
        verPrecios={esAdmin}
      />
    </>
  );
}
