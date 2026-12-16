import Link from 'next/link';
import { requerirRol } from '@/lib/auth';
import { ultimosEscaneos } from '@/modules/escaneos/service';
import { registrarEscaneoAction, quitarEscaneoAction, consultarEscaneoAction } from '@/modules/escaneos/actions';
import { ultimasImpresiones } from '@/modules/etiquetas/historial';
import EscanerInventario from './EscanerInventario';
import HistorialImpresiones from './HistorialImpresiones';

export const metadata = { title: 'Escáner · Nauty Blue' };

/**
 * Escáner (prueba): se escanea el QR y queda guardado en la base de datos
 * (tela, fecha, hora y quién lo escaneó).
 */
export default async function EscanearInventarioPage() {
  const sesion = await requerirRol('ADMIN', 'USUARIO', 'VERIFICADOR', 'CORTE');
  // El administrador de corte solo consulta los rollos: no los registra ni ve precios.
  const soloConsulta = sesion.rol === 'CORTE';
  const [recientes, impresiones, errores] = soloConsulta
    ? [[], [], []]
    : await Promise.all([ultimosEscaneos(), ultimasImpresiones(), ultimasImpresiones({ soloErrores: true })]);

  return (
    <>
      <div className="encabezado">
        <h1>Escáner</h1>
        <Link href="/telas">← Inventario Telas</Link>
      </div>
      {soloConsulta ? (
        <p className="ayuda">
          Escanea con la <strong>cámara</strong> o con la <strong>pistola</strong> el QR de un rollo para ver de qué tela es,
          cuántos metros tiene y de qué pedido llegó. Aquí solo se consulta: no se registra ni se cambia nada.
        </p>
      ) : (
      <p className="ayuda">
        Escanea con la <strong>cámara</strong> o con la <strong>pistola</strong>. El QR de un <strong>rollo</strong> (etiquetas
        que salen después de verificar el pedido) lo registra en su tela la primera vez; si se vuelve a escanear, solo muestra
        su información. Los demás QR (de la tela o de la tela en un pedido) solo muestran información.
      </p>
      )}
      <EscanerInventario
        recientesIniciales={recientes}
        registrar={soloConsulta ? consultarEscaneoAction : registrarEscaneoAction}
        quitar={soloConsulta ? null : quitarEscaneoAction}
        puedeVerPedidos={sesion.rol !== 'VERIFICADOR' && !soloConsulta}
        soloConsulta={soloConsulta}
      />
      {!soloConsulta && <HistorialImpresiones impresiones={impresiones} errores={errores} />}
    </>
  );
}
