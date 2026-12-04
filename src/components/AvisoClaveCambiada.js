'use client';

import { useSearchParams } from 'next/navigation';

/** Muestra un aviso cuando el usuario acaba de cambiar su contraseña (?clave=cambiada). */
export default function AvisoClaveCambiada() {
  const params = useSearchParams();
  if (params.get('clave') !== 'cambiada') return null;
  return <div className="alerta ok">Tu contraseña se cambió correctamente.</div>;
}
