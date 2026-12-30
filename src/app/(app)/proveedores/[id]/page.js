import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirRol } from '@/lib/auth';
import { obtenerProveedor } from '@/modules/proveedores/service';
import { actualizarProveedorAction } from '@/modules/proveedores/actions';
import ProveedorForm from '../ProveedorForm';

export default async function EditarProveedorPage({ params }) {
  await requerirRol('ADMIN', 'USUARIO');
  const { id } = await params;
  const idNumero = Number(id);
  if (!Number.isInteger(idNumero) || idNumero <= 0) notFound();

  const proveedor = await obtenerProveedor(idNumero);
  if (!proveedor) notFound();

  return (
    <>
      <div className="encabezado">
        <h1>Editar proveedor</h1>
        <Link href="/proveedores">← Volver</Link>
      </div>
      <div className="tarjeta">
        <ProveedorForm
          accion={actualizarProveedorAction.bind(null, proveedor.id)}
          inicial={{ nombre: proveedor.nombre, telefono: proveedor.telefono, correo: proveedor.correo, prefijo: proveedor.prefijo }}
          textoBoton="Guardar cambios"
        />
      </div>
    </>
  );
}
