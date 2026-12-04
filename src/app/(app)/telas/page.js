import { listarTelas } from '@/modules/telas/service';
import { cambiarFotoTelaAction, crearTelaAction, cambiarActivaTelaAction } from '@/modules/telas/actions';
import { obtenerSesion } from '@/lib/auth';
import GaleriaTelas from './GaleriaTelas';
import NuevaTelaForm from './NuevaTelaForm';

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
        Puedes agregar una tela aquí, o se crea sola al registrar una orden de compra con una referencia nueva.
        {esAdmin && ' Como administrador puedes cambiar la foto de cualquier tela.'} Si una tela ya no se compra,
        usa <strong>Deshabilitar</strong>: se conserva su historial pero no aparece al crear órdenes.
      </p>
      <NuevaTelaForm accion={crearTelaAction} />
      <GaleriaTelas
        telas={telas}
        esAdmin={esAdmin}
        accionCambiarFoto={cambiarFotoTelaAction}
        accionActiva={cambiarActivaTelaAction}
        busquedaInicial={busquedaInicial}
      />
    </>
  );
}
