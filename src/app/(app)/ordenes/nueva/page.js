import Link from 'next/link';
import { requerirRol } from '@/lib/auth';
import { listarProveedores } from '@/modules/proveedores/service';
import { listarTelas } from '@/modules/telas/service';
import { fechaHoy } from '@/lib/formato';
import { crearOrdenAction } from '@/modules/ordenes-compra/actions';
import { ultimasCompras } from '@/modules/compras/consumo';
import OrdenForm from './OrdenForm';

export const metadata = { title: 'Nueva orden de compra · Nauty Blue' };

/** Telas que vienen de "Qué comprar" (?telas=12:150,8:40), con el precio de su última compra. */
async function lineasSugeridas(texto, telas) {
  const pedidas = String(texto ?? '').split(',').map((x) => x.match(/^(\d{1,9}):([1-9]\d{0,5})$/)).filter(Boolean).slice(0, 50)
    .map(([, id, metros]) => ({ tela: telas.find((t) => t.id === Number(id)), metros }))
    .filter((x) => x.tela);
  if (!pedidas.length) return [];
  const compras = await ultimasCompras(pedidas.map((x) => x.tela.id));
  return pedidas.map(({ tela, metros }) => {
    const c = compras[tela.id];
    return { referencia: tela.referencia, color: tela.color ?? '', nombre: tela.nombre, metraje: metros, precioUnitario: c ? String(c.precio) : '', composicion: c?.composicion ?? '', ancho: c?.ancho ?? '' };
  });
}

export default async function NuevaOrdenPage({ searchParams }) {
  await requerirRol('ADMIN', 'USUARIO');
  const sp = await searchParams;
  const [proveedores, telas] = await Promise.all([listarProveedores({ soloActivos: true }), listarTelas({ soloActivas: true })]);
  const sugeridas = await lineasSugeridas(sp.telas, telas);

  return (
    <>
      <div className="encabezado">
        <h1>Nueva orden de compra</h1>
        <Link href="/ordenes">← Volver</Link>
      </div>
      <p className="ayuda">Llena los 3 pasos y presiona <strong>Guardar orden de compra</strong>. Los campos con <strong>*</strong> son obligatorios.</p>
      {sugeridas.length > 0 && <div className="alerta aviso">Se llenó con lo que falta según el consumo. Revisa proveedor, metros y precios antes de guardar: todavía no se ha pedido nada.</div>}
      {proveedores.length === 0 ? (
        <div className="tarjeta">
          Primero debes <Link href="/proveedores">registrar al menos un proveedor</Link>.
        </div>
      ) : (
        <OrdenForm
          proveedores={proveedores.map((p) => ({ id: p.id, nombre: p.nombre }))}
          telas={telas}
          hoy={fechaHoy()}
          sugeridas={sugeridas}
          proveedorSugerido={proveedores.some((p) => String(p.id) === sp.proveedor) ? sp.proveedor : ''}
          crearOrden={crearOrdenAction}
        />
      )}
    </>
  );
}
