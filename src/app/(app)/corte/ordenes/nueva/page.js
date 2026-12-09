import Link from 'next/link';
import { requerirRol } from '@/lib/auth';
import { fechaHoy } from '@/lib/formato';
import { opcionesOrdenCorte } from '@/modules/ordenes-corte/service';
import { crearOrdenCorteAction } from '@/modules/ordenes-corte/actions';
import OrdenCorteForm from '../OrdenCorteForm';

export const metadata = { title: 'Nueva orden de corte · Nauty Blue' };

export default async function NuevaOrdenCortePage() {
  await requerirRol('ADMIN', 'CORTE');
  const opciones = await opcionesOrdenCorte();
  return (
    <>
      <div className="encabezado">
        <h1>Nueva orden de corte</h1>
        <Link href="/corte/ordenes">← Volver</Link>
      </div>
      <OrdenCorteForm hoy={fechaHoy()} opciones={opciones} guardar={crearOrdenCorteAction} />
    </>
  );
}
