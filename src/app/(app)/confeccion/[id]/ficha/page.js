import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirRol } from '@/lib/auth';
import BotonImprimir from '@/components/BotonImprimir';
import { fichaDeConfeccion } from '@/modules/confeccion/ficha';
import FichaImpresa from '@/app/(app)/corte/trabajo/[id]/ficha/FichaImpresa';
import UnaHoja from '@/app/(app)/corte/trabajo/[id]/ficha/UnaHoja';
import { idValido } from '@/lib/numeros';

export const metadata = { title: 'Ficha de trabajo · Nauty Blue' };

/** Ficha final para Confección: lo que puso Diseño y lo que llenó Corte, sin precios ni tiempos de Corte. */
export default async function FichaConfeccionPage({ params }) {
  await requerirRol('ADMIN', 'CONFECCION');
  const id = idValido((await params).id);
  const f = id ? await fichaDeConfeccion(id) : null;
  if (!f) notFound();
  return (
    <>
      <div className="encabezado no-imprimir">
        <h1>Ficha de trabajo · OP {f.op}</h1>
        <div className="botones-descarga">
          <Link href={`/confeccion/${id}`}>← Volver</Link>
          <BotonImprimir texto="Imprimir ficha" simple />
          <a href={`/confeccion/${id}/ficha/descargar`} className="boton secundario" download>⬇ Descargar PDF</a>
        </div>
      </div>
      <FichaImpresa f={f} esAdmin={false} />
      <UnaHoja />
    </>
  );
}
