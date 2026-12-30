'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import LogoAnimado from './LogoAnimado';

/**
 * Menú de la aplicación: una barra rosada a la izquierda con el logo, las secciones
 * (ej. "Entrada de telas" y "Corte"), los enlaces de la sección por grupos y, abajo, quién entró.
 * En el celular la barra se esconde: arriba queda una franja con el botón de menú, y la barra
 * entra deslizándose desde la izquierda.
 * @param secciones [{ clave, titulo, inicio, prefijos?, grupos: [{ titulo, enlaces: [{ href, texto }] }] }]
 * @param conMenu false cuando la persona tiene contraseña temporal (solo ve el logo y Salir)
 * @param usuario { nombre, rol } (rol ya en texto, ej. "Administrador")
 * @param accionSalir acción del servidor que cierra la sesión
 */
export default function MenuPrincipal({ secciones, conMenu, usuario, accionSalir }) {
  const ruta = usePathname();
  const [abierto, setAbierto] = useState(false);
  // En el celular la franja de arriba se esconde al bajar por la página y vuelve al subir.
  const [oculta, setOculta] = useState(false);
  const botonAbrir = useRef(null);
  const botonCerrar = useRef(null);
  const yaAbrio = useRef(false);
  const { seccion, activo } = ubicar(secciones, ruta);

  // Al cambiar de página se cierra el menú del celular; con Escape también.
  useEffect(() => {
    setAbierto(false);
    setOculta(false);
  }, [ruta]);
  useEffect(() => {
    let ultimo = window.scrollY;
    let esperando = false;
    const alMover = () => {
      if (esperando) return;
      esperando = true;
      requestAnimationFrame(() => {
        esperando = false;
        const y = window.scrollY;
        if (Math.abs(y - ultimo) < 8) return; // los movimientos pequeños no cuentan
        setOculta(y > ultimo && y > 120);
        ultimo = y;
      });
    };
    window.addEventListener('scroll', alMover, { passive: true });
    return () => window.removeEventListener('scroll', alMover);
  }, []);
  useEffect(() => {
    if (!abierto) return undefined;
    const alTeclear = (e) => e.key === 'Escape' && setAbierto(false);
    document.addEventListener('keydown', alTeclear);
    return () => document.removeEventListener('keydown', alTeclear);
  }, [abierto]);
  // Al abrir, el foco pasa al botón de cerrar; al cerrar, vuelve al botón de menú.
  useEffect(() => {
    if (abierto) {
      yaAbrio.current = true;
      botonCerrar.current?.focus();
    } else if (yaAbrio.current && botonAbrir.current?.offsetParent) {
      botonAbrir.current.focus();
    }
  }, [abierto]);

  const iniciales = sacarIniciales(usuario.nombre);
  // Pendientes que se avisan en el menú (ej. rollos de corte por cerrar).
  const pendientes = conMenu
    ? secciones.flatMap((s) => s.grupos.flatMap((g) => g.enlaces)).reduce((t, e) => t + (e.aviso > 0 ? e.aviso : 0), 0)
    : 0;
  const pestanasSecciones = conMenu && secciones.length > 1 && (
    <nav className="secciones" aria-label="Secciones">
      {secciones.map((s) => (
        <Link
          key={s.clave}
          href={s.inicio}
          className={s.clave === seccion?.clave ? 'activa' : undefined}
          aria-current={s.clave === seccion?.clave ? 'true' : undefined}
        >
          {s.titulo}
        </Link>
      ))}
    </nav>
  );

  return (
    <>
      {/* Solo en el celular y la tableta */}
      <header className={`barra-celular${oculta && !abierto ? ' oculta' : ''}`}>
        <div className="barra-celular-fila">
          <button
            type="button"
            ref={botonAbrir}
            className="boton-icono"
            aria-label={pendientes ? `Abrir menú (${pendientes} ${pendientes === 1 ? 'pendiente' : 'pendientes'})` : 'Abrir menú'}
            aria-expanded={abierto}
            aria-controls="menu-lateral"
            onClick={() => setAbierto(true)}
          >
            <Icono nombre="menu" tamano={24} />
            {pendientes > 0 && <span className="punto-aviso" aria-hidden="true" />}
          </button>
          <Link href="/" className="marca" aria-label="Inicio">
            <LogoAnimado />
          </Link>
          <span className="avatar" title={usuario.nombre} aria-hidden="true">{iniciales}</span>
        </div>
        {pestanasSecciones}
      </header>

      {abierto && <div className="lateral-fondo" onClick={() => setAbierto(false)} aria-hidden="true" />}

      <aside id="menu-lateral" className={`lateral${abierto ? ' abierto' : ''}`}>
        <div className="lateral-cabeza">
          <Link href="/" className="marca" aria-label="Inicio">
            <LogoAnimado />
          </Link>
          <button ref={botonCerrar} type="button" className="boton-icono cerrar-menu" aria-label="Cerrar menú" onClick={() => setAbierto(false)}>
            <Icono nombre="cerrar" tamano={22} />
          </button>
        </div>

        {pestanasSecciones}

        {conMenu && seccion && (
          <nav className="menu" aria-label={`Menú de ${seccion.titulo}`}>
            {seccion.grupos.map((g) => (
              <div className="grupo" key={g.titulo}>
                <span className="grupo-titulo">{g.titulo}</span>
                {g.enlaces.map((e) => (
                  <Link
                    key={e.href}
                    href={e.href}
                    className={e.href === activo ? 'activo' : undefined}
                    aria-current={e.href === activo ? 'page' : undefined}
                  >
                    <Icono nombre={ICONOS[e.href] ?? 'punto'} />
                    {e.texto}
                    {e.aviso > 0 && (
                      <span className="menu-aviso">
                        <span aria-hidden="true">{e.aviso}</span>
                        <span className="sr-only">{e.aviso === 1 ? '1 pendiente' : `${e.aviso} pendientes`}</span>
                      </span>
                    )}
                  </Link>
                ))}
              </div>
            ))}
          </nav>
        )}

        <div className="lateral-usuario">
          <span className="avatar" aria-hidden="true">{iniciales}</span>
          <div className="lateral-usuario-datos">
            <strong>{usuario.nombre}</strong>
            <span>{usuario.rol}</span>
          </div>
          <form action={accionSalir}>
            <button type="submit" className="boton-salir">Salir</button>
          </form>
        </div>
      </aside>
    </>
  );
}

/**
 * Ruta de migas que va encima del título de cada página, ej. "Entrada de telas / Compras".
 * Sale del mismo menú, así que no hay que escribirla en cada página.
 */
export function Migas({ secciones }) {
  const ruta = usePathname();
  const { seccion, grupo } = ubicar(secciones, ruta);
  if (!seccion) return null;
  const partes = [seccion.titulo, grupo && grupo.titulo !== seccion.titulo ? grupo.titulo : null].filter(Boolean);
  return <p className="migas">{partes.join(' / ')}</p>;
}

/** Sección, grupo y enlace del menú que corresponden a la dirección actual. */
function ubicar(secciones, ruta) {
  const coincide = (href) => ruta === href || ruta.startsWith(`${href}/`);
  const seccion = secciones.find((s) => (s.prefijos ?? []).some(coincide)) ?? secciones[0];
  if (!seccion) return {};
  const enlaces = seccion.grupos.flatMap((g) => g.enlaces.map((e) => ({ href: e.href, grupo: g })));
  const mejor = enlaces.filter((e) => coincide(e.href)).sort((a, b) => b.href.length - a.href.length)[0];
  return { seccion, grupo: mejor?.grupo ?? null, activo: mejor?.href };
}

/** "Compras 1" -> "C1"; "Administrador" -> "AD". */
function sacarIniciales(nombre = '') {
  const palabras = nombre.trim().split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return '?';
  if (palabras.length === 1) return palabras[0].slice(0, 2).toUpperCase();
  return (palabras[0][0] + palabras[1][0]).toUpperCase();
}

/** Ícono de cada enlace del menú. */
const ICONOS = {
  '/pedidos': 'caja',
  '/ordenes': 'documento',
  '/ordenes/nueva': 'mas',
  '/ordenes/consumo': 'tablero',
  '/recepcion': 'camion',
  '/devoluciones': 'devolver',
  '/proveedores': 'tienda',
  '/telas': 'rollo',
  '/telas/escanear': 'lupa',
  '/inventario': 'estante',
  '/usuarios': 'personas',
  '/reportes/llegadas': 'reporte',
  '/corte/trabajo': 'tablero',
  '/corte/trabajo/nueva': 'mas',
  '/corte/fichas': 'lupa',
  '/corte/tiempos': 'reporte',
  '/corte/reportes': 'reporte',
  '/corte/cortadores': 'persona',
  '/confeccion': 'maquina',
  '/confeccion/categorias': 'estante',
  '/costos': 'documento',
  '/costos/minuto': 'reloj',
};

const TRAZOS = {
  caja: <><path d="M4 7l8-4 8 4v10l-8 4-8-4z" /><path d="M4 7l8 4 8-4M12 11v10" /></>,
  documento: <><path d="M7 3h7l5 5v13H7z" /><path d="M14 3v5h5M10 13h6M10 17h6" /></>,
  mas: <><circle cx="12" cy="12" r="9" /><path d="M12 8v8M8 12h8" /></>,
  camion: <><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7" /><circle cx="7" cy="18" r="2" /><circle cx="17" cy="18" r="2" /></>,
  devolver: <><path d="M9 14L4 9l5-5" /><path d="M4 9h10a6 6 0 010 12h-3" /></>,
  tienda: <path d="M4 10l1-6h14l1 6M4 10h16v10H4zM9 20v-5h6v5" />,
  rollo: <><ellipse cx="7" cy="12" rx="3" ry="6" /><path d="M7 6h12v12H7" /></>,
  estante: <path d="M4 4h16v16H4zM4 10h16M4 15h16" />,
  personas: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0113 0M16 4.5a3.5 3.5 0 010 7M18 14a6 6 0 013.5 6" /></>,
  persona: <><circle cx="12" cy="8" r="4" /><path d="M4.5 21a7.5 7.5 0 0115 0" /></>,
  tijeras: <><circle cx="6" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><path d="M8.5 7.5L20 18M8.5 16.5L20 6" /></>,
  maquina: <><path d="M4 19h16M6 19v-3h12v3M8 8h11v8M8 8V5h4v3M8 8v4M6.5 12h3" /></>,
  reloj: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  lupa: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></>,
  tablero: <><rect x="3.5" y="4" width="17" height="16" rx="2" /><path d="M9 4v16M15 4v16M5.5 8h1.5M11 8h2M17 8h1.5M11 12h2" /></>,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  cerrar: <path d="M6 6l12 12M18 6L6 18" />,
  punto: <circle cx="12" cy="12" r="3" />,
  reporte: <><path d="M6 3.5h8.5L19 8v12.5H6z" /><path d="M14 3.5V8h5" /><path d="M9.5 17v-3M12.5 17v-5M15.5 17v-2" /></>,
};

function Icono({ nombre, tamano = 18 }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={tamano}
      height={tamano}
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {TRAZOS[nombre] ?? TRAZOS.punto}
    </svg>
  );
}
