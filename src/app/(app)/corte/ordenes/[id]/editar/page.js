import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { requerirRol } from '@/lib/auth';
import { fechaHoy } from '@/lib/formato';
import { obtenerOrdenCorte, hojaCerrada, opcionesOrdenCorte } from '@/modules/ordenes-corte/service';
import { rollosSinHoja } from '@/modules/salidas-rollo/service';
import { actualizarOrdenCorteAction } from '@/modules/ordenes-corte/actions';
import OrdenCorteForm from '../../OrdenCorteForm';

export const metadata = { title: 'Editar orden de corte · Nauty Blue' };

export default async function EditarOrdenCortePage({ params }) {
  await requerirRol('ADMIN', 'CORTE');
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const orden = await obtenerOrdenCorte(id);
  if (!orden) notFound();
  // Una hoja ya guardada llena no se edita.
  if (await hojaCerrada(orden)) redirect(`/corte/ordenes/${id}`);
  // Hoja de una orden de trabajo: los rollos escaneados en Extendido después de hacer la hoja entran solos al tendido.
  const otId = orden.ordenTrabajo?.id ?? null;
  const [opciones, rollosExtendido] = await Promise.all([
    opcionesOrdenCorte({ ordenTrabajoId: otId }),
    otId ? rollosSinHoja(otId) : [],
  ]);
  // Si un cortador de la orden ya no está activo, se mantiene en la lista para no perderlo.
  for (const c of orden.cortadores) if (!opciones.cortadores.some((x) => x.id === c.id)) opciones.cortadores.push(c);

  return (
    <>
      <div className="encabezado">
        <h1>Editar orden de corte · OP {orden.op}</h1>
        <Link href={`/corte/ordenes/${orden.id}`}>← Volver</Link>
      </div>
      <OrdenCorteForm
        inicial={orden}
        hoy={fechaHoy()}
        opciones={opciones}
        guardar={actualizarOrdenCorteAction.bind(null, orden.id)}
        textoBoton="Guardar cambios"
        rollosExtendido={rollosExtendido}
      />
    </>
  );
}
