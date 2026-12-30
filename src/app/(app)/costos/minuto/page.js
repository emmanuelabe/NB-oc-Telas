import { requerirAdmin } from '@/lib/auth';
import { leerParametros } from '@/modules/costos/service';
import { minutosRegistrados } from '@/modules/confeccion/service';
import MinutoForm from './MinutoForm';

export const metadata = { title: 'Valor del minuto · Nauty Blue' };

export default async function ValorMinutoPage() {
  await requerirAdmin();
  const [parametros, registrados] = await Promise.all([leerParametros(), minutosRegistrados(30)]);
  return (
    <>
      <h1>Valor del minuto</h1>
      <p className="ayuda">
        Cuánto le cuesta a la empresa cada minuto de trabajo de una persona, en Confección y en Corte. Se suma lo que cuestan las personas y los gastos
        del área en el mes, y se divide por los minutos que de verdad se trabajan.
      </p>
      <MinutoForm inicial={parametros} registrados={registrados} />
    </>
  );
}
