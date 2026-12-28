import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { requerirRol } from '@/lib/auth';
import { obtenerOrden } from '@/modules/ordenes-compra/service';
import { editarOrdenAction } from '@/modules/ordenes-compra/actions';
import EditarOrdenForm from './EditarOrdenForm';

export const metadata = { title: 'Editar orden de compra · Nauty Blue' };

// Corregir datos pequeños de una orden pendiente (solo el administrador). Cuando ya llegó, no se puede cambiar.
export default async function EditarOrdenPage({ params }) {
  await requerirRol('ADMIN');
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const orden = await obtenerOrden(id);
  if (!orden) notFound();
  if (orden.estado !== 'PENDIENTE') redirect(`/ordenes/${id}`);

  return (
    <>
      <div className="encabezado">
        <h1>Editar orden {orden.numero}</h1>
        <Link href={`/ordenes/${id}`}>← Volver sin guardar</Link>
      </div>
      <p className="ayuda">
        Puedes cambiar la fecha de llegada, los metros, el precio y las observaciones. El proveedor y las telas no se cambian.
        Queda anotado qué cambió y quién lo hizo.
      </p>
      <EditarOrdenForm
        orden={{
          id: orden.id,
          proveedor: orden.proveedor.nombre,
          fecha: orden.fecha,
          fechaEsperada: orden.fechaEsperada,
          observaciones: orden.observaciones,
          telas: orden.detalles.map((d) => ({ id: d.id, referencia: d.referencia, nombre: d.nombre, metraje: d.metraje, precioUnitario: d.precioUnitario })),
        }}
        guardar={editarOrdenAction.bind(null, id)}
      />
    </>
  );
}
