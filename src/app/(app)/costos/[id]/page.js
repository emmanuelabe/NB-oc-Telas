import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirAdmin } from '@/lib/auth';
import { formatoFechaHora } from '@/lib/formato';
import { obtenerHojaCosto } from '@/modules/costos/service';
import HojaCostoForm from './HojaCostoForm';
import { idValido } from '@/lib/numeros';

export const metadata = { title: 'Hoja de costos · Nauty Blue' };

/** Hoja de costos de una referencia: la guardada o, si no hay, la que se llena sola con los datos de hoy. */
export default async function HojaCostoPage({ params }) {
  await requerirAdmin();
  const id = idValido((await params).id);
  const h = id ? await obtenerHojaCosto(id) : null;
  if (!h) notFound();
  return (
    <>
      <div className="encabezado no-imprimir">
        <h1>Hoja de costos · OP {h.calculada.op}</h1>
        <div className="botones-descarga">
          <Link href="/costos">← Volver</Link>
          <Link href={`/confeccion/${id}`} className="boton secundario">Tiempos de confección</Link>
        </div>
      </div>
      <HojaCostoForm
        key={h.guardadaEn ?? 'nueva'}
        ordenId={id}
        calculada={h.calculada}
        guardada={h.guardada}
        cambios={h.cambios}
        textoGuardada={h.guardadaEn ? `Guardada el ${formatoFechaHora(h.guardadaEn)} por ${h.guardadaPor}.` : ''}
      />
    </>
  );
}
