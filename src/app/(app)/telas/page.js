import { listarTelas } from '@/modules/telas/service';
import { cambiarFotoTelaAction } from '@/modules/telas/actions';
import { obtenerSesion } from '@/lib/auth';
import GaleriaTelas from './GaleriaTelas';

export const metadata = { title: 'Telas · Nauty Blue' };

export default async function TelasPage({ searchParams }) {
  const sp = await searchParams;
  const busquedaInicial = typeof sp.q === 'string' ? sp.q : '';
  // Se cargan todas las telas y el filtro se hace en el navegador mientras se escribe.
  const [telas, sesion] = await Promise.all([listarTelas(), obtenerSesion()]);
  const esAdmin = sesion?.rol === 'ADMIN';

  return (
    <>
      <h1>Telas</h1>
      <p className="ayuda">
        Las telas se crean automáticamente al registrar una orden de compra con una referencia nueva.
        {esAdmin && ' Como administrador puedes cambiar la foto de cualquier tela.'}
      </p>
      <GaleriaTelas
        telas={telas}
        esAdmin={esAdmin}
        accionCambiarFoto={cambiarFotoTelaAction}
        busquedaInicial={busquedaInicial}
      />
    </>
  );
}
