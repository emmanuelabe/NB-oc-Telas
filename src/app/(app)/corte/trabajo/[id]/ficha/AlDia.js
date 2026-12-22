'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

const CADA = 30_000;

/**
 * Pone al día la pantalla abierta cuando la ficha cambia (Diseño guardó el Excel o alguien la editó en otro
 * equipo). Lo que se esté escribiendo no se pierde. Con la pestaña oculta no consulta.
 */
export default function AlDia({ ordenId, version }) {
  const router = useRouter();
  useEffect(() => {
    let vivo = true;
    const revisar = async () => {
      if (document.hidden) return;
      try {
        const r = await fetch(`/corte/trabajo/${ordenId}/version`, { cache: 'no-store' });
        if (!r.ok) return;
        const nueva = (await r.json()).version;
        if (vivo && nueva !== version) router.refresh();
      } catch {
        /* sin conexión: se intenta en la siguiente vuelta */
      }
    };
    const t = setInterval(revisar, CADA);
    document.addEventListener('visibilitychange', revisar);
    return () => {
      vivo = false;
      clearInterval(t);
      document.removeEventListener('visibilitychange', revisar);
    };
  }, [ordenId, version, router]);
  return null;
}
