'use client';

import { useTransition } from 'react';
import Temporizador from '@/components/Temporizador';

/** Temporizador en la vista de la orden: iniciar/parar se guarda al instante en la base de datos. */
export default function TemporizadorOrden({ id, valor, accion }) {
  const [ocupado, iniciar] = useTransition();
  return <Temporizador valor={valor} ocupado={ocupado} onAccion={(a) => iniciar(() => accion(id, a))} />;
}
