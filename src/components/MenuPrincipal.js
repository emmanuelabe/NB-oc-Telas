'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/**
 * Menú de la barra superior, organizado por grupos.
 * Resalta la sección en la que está el usuario (el enlace que mejor coincide con la dirección actual).
 * @param grupos [{ titulo, enlaces: [{ href, texto }] }]
 */
export default function MenuPrincipal({ grupos }) {
  const ruta = usePathname();
  const coincide = (href) => ruta === href || ruta.startsWith(`${href}/`);
  const activo = grupos
    .flatMap((g) => g.enlaces.map((e) => e.href))
    .filter(coincide)
    .sort((a, b) => b.length - a.length)[0];

  return (
    <nav className="menu" aria-label="Menú principal">
      {grupos.map((g) => (
        <div className="grupo" key={g.titulo}>
          <span className="grupo-titulo">{g.titulo}</span>
          <div className="grupo-enlaces">
            {g.enlaces.map((e) => (
              <Link
                key={e.href}
                href={e.href}
                className={e.href === activo ? 'activo' : undefined}
                aria-current={e.href === activo ? 'page' : undefined}
              >
                {e.texto}
              </Link>
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
}
