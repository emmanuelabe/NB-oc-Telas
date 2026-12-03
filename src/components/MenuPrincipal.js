'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/**
 * Menú de la barra superior. Resalta la sección en la que está el usuario
 * (se elige el enlace que mejor coincide con la dirección actual).
 */
export default function MenuPrincipal({ enlaces }) {
  const ruta = usePathname();
  const coincide = (href) => ruta === href || ruta.startsWith(`${href}/`);
  const activo = enlaces
    .map((e) => e.href)
    .filter(coincide)
    .sort((a, b) => b.length - a.length)[0];

  return (
    <nav aria-label="Menú principal">
      {enlaces.map((e) => (
        <Link key={e.href} href={e.href} className={e.href === activo ? 'activo' : undefined}
          aria-current={e.href === activo ? 'page' : undefined}>
          {e.texto}
        </Link>
      ))}
    </nav>
  );
}
