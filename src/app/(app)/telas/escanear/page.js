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
        <Link href="/telas">← Inventario Telas</Link>
      </div>
      <p className="ayuda">
        Escanea con la <strong>cámara</strong> o con la <strong>pistola</strong>. El QR de un <strong>rollo</strong> (etiquetas
        que salen después de verificar el pedido) lo registra en su tela la primera vez; si se vuelve a escanear, solo muestra
        su información. Los demás QR (de la tela o de la tela en un pedido) solo muestran información.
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
