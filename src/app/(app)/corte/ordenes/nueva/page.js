import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requerirRol } from '@/lib/auth';
import { fechaHoy } from '@/lib/formato';
import { personasDe, resumenTiempos, sinPrecios } from '@/lib/trabajo';
import { opcionesOrdenCorte } from '@/modules/ordenes-corte/service';
import { ordenParaCierre } from '@/modules/ordenes-trabajo/service';
import { crearOrdenCorteAction } from '@/modules/ordenes-corte/actions';
import OrdenCorteForm from '../OrdenCorteForm';

export const metadata = { title: 'Hoja de corte · Nauty Blue' };

export default async function NuevaOrdenCortePage({ searchParams }) {
  await requerirRol('ADMIN', 'CORTE');
  const otId = Number((await searchParams)?.ot);
  const conOt = Number.isInteger(otId) && otId > 0;
  // La hoja de corte solo se llena desde una orden de trabajo (al final de Tiqueteo).
  if (!conOt) redirect('/corte/trabajo');
  const [opciones, cierre] = await Promise.all([
    // En la hoja de una orden de trabajo, sus rollos de Extendido no salen como "en corte en otra orden".
    opcionesOrdenCorte({ ordenTrabajoId: conOt ? otId : null }),
    conOt ? ordenParaCierre(otId) : null,
  ]);

  // Hoja de cierre de una orden de trabajo (se llega desde su detalle).
  if (cierre?.error) {
    return (
      <>
        <div className="encabezado">
          <h1>Hoja de corte de cierre</h1>
          <Link href={cierre.orden ? `/corte/trabajo/${cierre.orden.id}` : '/corte/trabajo'}>← Volver</Link>
        </div>
        <div className="alerta error" role="alert">{cierre.error}.</div>
      </>
    );
  }
  const ot = cierre?.orden ?? null;
  const ordenTrabajo = ot
    ? {
        id: ot.id,
        op: ot.op,
        referencia: ot.referencia,
        // Telas de la ficha técnica: la hoja las busca en el inventario y las pone solas.
        telas: sinPrecios(ot).telas,
        descripcion: ot.descripcion,
        // Tallas de la ficha técnica: el encargado escribe lo real en la hoja.
        tallas: ot.tallas,
        colores: [...new Set(ot.telas.map((t) => String(t.color ?? '').trim()).filter(Boolean))],
        // Rollos escaneados en Extendido: llegan solos al tendido de la hoja.
        rollosExtendido: ot.rollos.filter((x) => !x.enHoja).map((x) => ({ tipo: x.rollo.tipo, id: x.rollo.id })),
        personas: ot.subprocesos.flatMap((s) => personasDe(s))
          .filter((p, i, l) => l.findIndex((x) => x.id === p.id) === i),
        tiempoSegundos: resumenTiempos(ot.subprocesos).suma,
      }
    : null;

  return (
    <>
      <div className="encabezado">
        <h1>Hoja de corte · OP {ot.op}</h1>
        <Link href={`/corte/trabajo/${ot.id}`}>← Volver</Link>
      </div>
      <OrdenCorteForm
        hoy={fechaHoy()}
        opciones={opciones}
        guardar={crearOrdenCorteAction}
        ordenTrabajo={ordenTrabajo}
        textoBoton="Guardar hoja de corte"
      />
    </>
  );
}
