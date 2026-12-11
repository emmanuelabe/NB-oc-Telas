import Link from 'next/link';
import { requerirRol } from '@/lib/auth';
import { fechaHoy } from '@/lib/formato';
import { personasDe, SUBPROCESOS, resumenTiempos } from '@/lib/trabajo';
import { opcionesOrdenCorte } from '@/modules/ordenes-corte/service';
import { ordenParaCierre } from '@/modules/ordenes-trabajo/service';
import { crearOrdenCorteAction } from '@/modules/ordenes-corte/actions';
import OrdenCorteForm from '../OrdenCorteForm';

export const metadata = { title: 'Nueva orden de corte · Nauty Blue' };

// "Jacquard rosado" y "JACQUARD" se comparan sin tildes ni mayúsculas.
const normal = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toUpperCase();

/** Telas de la ficha técnica que están en el catálogo (por su nombre). */
function telasDelCatalogo(telasFicha, catalogo) {
  const porNombre = new Map(catalogo.map((t) => [normal(t), t]));
  const encontradas = [];
  for (const fila of telasFicha) {
    const nombre = normal(fila.tela);
    if (!nombre) continue;
    // Exacta, o la del catálogo cuyo nombre está al principio (ej. "JACQUARD ROSADO" -> JACQUARD).
    const tela = porNombre.get(nombre) ?? catalogo.find((t) => nombre.startsWith(`${normal(t)} `));
    if (tela && !encontradas.includes(tela)) encontradas.push(tela);
  }
  return encontradas;
}

export default async function NuevaOrdenCortePage({ searchParams }) {
  await requerirRol('ADMIN', 'CORTE');
  const otId = Number((await searchParams)?.ot);
  const conOt = Number.isInteger(otId) && otId > 0;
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
        telas: telasDelCatalogo(ot.telas, opciones.telas),
        descripcion: ot.descripcion,
        colores: [...new Set(ot.telas.map((t) => String(t.color ?? '').trim()).filter(Boolean))],
        // Rollos escaneados en Extendido: llegan solos al tendido de la hoja.
        rollosExtendido: ot.rollos.filter((x) => !x.enHoja).map((x) => ({ tipo: x.rollo.tipo, id: x.rollo.id })),
        personas: SUBPROCESOS.flatMap((tipo) => personasDe(ot.subprocesos.find((s) => s.tipo === tipo)))
          .filter((p, i, l) => l.findIndex((x) => x.id === p.id) === i),
        tiempoSegundos: resumenTiempos(ot.subprocesos).suma,
      }
    : null;

  return (
    <>
      <div className="encabezado">
        <h1>{ot ? `Hoja de corte · OP ${ot.op}` : 'Nueva orden de corte'}</h1>
        <Link href={ot ? `/corte/trabajo/${ot.id}` : '/corte/ordenes'}>← Volver</Link>
      </div>
      <OrdenCorteForm
        hoy={fechaHoy()}
        opciones={opciones}
        guardar={crearOrdenCorteAction}
        ordenTrabajo={ordenTrabajo}
        textoBoton={ot ? 'Guardar hoja de corte' : undefined}
      />
    </>
  );
}
