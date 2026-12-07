import Link from 'next/link';
import { requerirRol } from '@/lib/auth';
import { ultimosEscaneos } from '@/modules/escaneos/service';
import { registrarEscaneoAction, quitarEscaneoAction } from '@/modules/escaneos/actions';
import EscanerInventario from './EscanerInventario';

export const metadata = { title: 'Escáner · Nauty Blue' };

/**
 * Escáner (prueba): se escanea el QR y queda guardado en la base de datos
 * (tela, fecha, hora y quién lo escaneó).
 */
export default async function EscanearInventarioPage() {
  const sesion = await requerirRol('ADMIN', 'USUARIO', 'VERIFICADOR');
  const recientes = await ultimosEscaneos();

  return (
    <>
      <div className="encabezado">
        <h1>Escáner</h1>
        <Link href="/telas">← Telas</Link>
      </div>
      <p className="ayuda">
        Escanea el QR con la <strong>cámara</strong> o con la <strong>pistola</strong>: se guarda en la base de datos y se
        muestra la información de la tela y de su pedido. Los QR de cada pedido se imprimen desde el detalle de la orden.
      </p>
      <EscanerInventario
        recientesIniciales={recientes}
        registrar={registrarEscaneoAction}
        quitar={quitarEscaneoAction}
        puedeVerPedidos={sesion.rol !== 'VERIFICADOR'}
      />
    </>
  );
}
