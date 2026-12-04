import Link from 'next/link';
import { listarProveedores } from '@/modules/proveedores/service';
import { listarTelas } from '@/modules/telas/service';
import { fechaHoy } from '@/lib/formato';
import { crearOrdenAction } from '@/modules/ordenes-compra/actions';
import OrdenForm from './OrdenForm';

export const metadata = { title: 'Nueva orden de compra · Nauty Blue' };

export default async function NuevaOrdenPage() {
  const [proveedores, telas] = await Promise.all([listarProveedores({ soloActivos: true }), listarTelas({ soloActivas: true })]);

  return (
    <>
      <div className="encabezado">
        <h1>Nueva orden de compra</h1>
        <Link href="/ordenes">← Volver</Link>
      </div>
      <p className="ayuda">Llena los 3 pasos y presiona <strong>Guardar orden de compra</strong>. Los campos con <strong>*</strong> son obligatorios.</p>
      {proveedores.length === 0 ? (
        <div className="tarjeta">
          Primero debes <Link href="/proveedores">registrar al menos un proveedor</Link>.
        </div>
      ) : (
        <OrdenForm
          proveedores={proveedores.map((p) => ({ id: p.id, nombre: p.nombre }))}
          telas={telas}
          hoy={fechaHoy()}
          crearOrden={crearOrdenAction}
        />
      )}
    </>
  );
}
