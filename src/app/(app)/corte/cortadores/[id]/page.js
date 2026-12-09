import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirRol } from '@/lib/auth';
import { obtenerCortador } from '@/modules/cortadores/service';
import { actualizarCortadorAction } from '@/modules/cortadores/actions';
import CortadorForm from '../CortadorForm';

export const metadata = { title: 'Editar cortador · Nauty Blue' };

export default async function EditarCortadorPage({ params }) {
  await requerirRol('ADMIN', 'CORTE');
  const { id } = await params;
  const idNumero = Number(id);
  if (!Number.isInteger(idNumero) || idNumero <= 0) notFound();

  const cortador = await obtenerCortador(idNumero);
  if (!cortador) notFound();

  return (
    <>
      <div className="encabezado">
        <h1>Editar cortador</h1>
        <Link href="/corte/cortadores">← Volver</Link>
      </div>
      <div className="tarjeta">
        <CortadorForm
          accion={actualizarCortadorAction.bind(null, cortador.id)}
          inicial={{ nombre: cortador.nombre, cargo: cortador.cargo, documento: cortador.documento }}
          textoBoton="Guardar cambios"
        />
      </div>
    </>
  );
}
