/**
 * Logo de Nauty Blue con las letras animadas: al cargar entran una por una saltando y luego,
 * cada pocos segundos, hacen una "ola" (la flor gira). Cada letra es un recorte del logo
 * (public/marca/letras) puesto en su misma posición, así que se ve igual al logo original.
 * Si el usuario pidió menos movimiento en su equipo, no se anima.
 */
const ANCHO = 426;
const ALTO = 101;
const LETRAS = [
  { letra: 'N', x: 13, y: 13, w: 50, h: 59 },
  { letra: 'a', x: 65, y: 28, w: 36, h: 43 },
  { letra: 'u', x: 105, y: 28, w: 34, h: 44 },
  { letra: 'T', x: 131, y: 13, w: 47, h: 59 },
  { letra: 'y', x: 162, y: 30, w: 44, h: 59 },
  { letra: 'flor', x: 210, y: 18, w: 49, h: 50 },
  { letra: 'B', x: 265, y: 13, w: 45, h: 58 },
  { letra: 'l', x: 313, y: 13, w: 14, h: 58 },
  { letra: 'u2', x: 330, y: 28, w: 39, h: 43 },
  { letra: 'e', x: 373, y: 15, w: 41, h: 56 },
];

const pct = (valor, total) => `${(valor / total) * 100}%`;

export default function LogoAnimado({ className = '' }) {
  return (
    <span className={`logo-animado ${className}`} role="img" aria-label="Nauty Blue">
      {LETRAS.map((l, i) => (
        <img
          key={l.letra}
          src={`/marca/letras/${l.letra}.png`}
          alt=""
          aria-hidden="true"
          data-sin-visor
          draggable={false}
          className={`letra letra-${l.letra}`}
          style={{ left: pct(l.x, ANCHO), top: pct(l.y, ALTO), width: pct(l.w, ANCHO), height: pct(l.h, ALTO), '--i': i }}
        />
      ))}
    </span>
  );
}
