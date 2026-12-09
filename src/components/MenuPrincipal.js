'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/**
 * Menú de la barra superior. La aplicación está dividida en secciones (ej. "Entrada de telas" y
 * "Corte"): arriba se escoge la sección y debajo salen sus grupos de enlaces. La sección activa es
 * la de la dirección actual; resalta el enlace que mejor coincide.
 * @param secciones [{ clave, titulo, inicio, prefijos?, grupos: [{ titulo, enlaces: [{ href, texto }] }] }]
 */
export default function MenuPrincipal({ secciones }) {
  const ruta = usePathname();
  const coincide = (href) => ruta === href || ruta.startsWith(`${href}/`);
  const seccion = secciones.find((s) => (s.prefijos ?? []).some(coincide)) ?? secciones[0];
  if (!seccion) return null;
  const activo = seccion.grupos
    .flatMap((g) => g.enlaces.map((e) => e.href))
    .filter(coincide)
    .sort((a, b) => b.length - a.length)[0];

  return (
    <>
      {secciones.length > 1 && (
        <nav className="secciones" aria-label="Secciones">
          {secciones.map((s) => (
            <Link
              key={s.clave}
              href={s.inicio}
              className={s.clave === seccion.clave ? 'activa' : undefined}
              aria-current={s.clave === seccion.clave ? 'true' : undefined}
            >
              {s.titulo}
            </Link>
          ))}
        </nav>
      )}
      <nav className="menu" aria-label={`Menú de ${seccion.titulo}`}>
        {seccion.grupos.map((g) => (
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
    </>
  );
}
