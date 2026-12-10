/**
 * Escena del inicio de sesión, como una toma de cine: tres rollos de tela (blanco, rosado medio y
 * rosado de la marca) y una tela blanca que cae del rollo de abajo hasta el piso.
 * Ocupa todo el panel rosado, detrás del texto. El movimiento está en globals.css (.login-escena):
 * los rollos entran uno tras otro, la tela se desenrolla y luego se mece sola y con el cursor.
 */
const ROLLOS = [
  // De abajo hacia arriba, para que el de arriba quede encima al dibujarse.
  // El de abajo no se corre con el cursor porque de él cuelga la tela.
  { x: 150, y: 250, cuerpo: 'rollo-c', borde: '#ff7fc0', espiral: '#a50065', centro: '#5c0036', fijo: true },
  { x: 110, y: 135, cuerpo: 'rollo-b', borde: '#ffd6ea', espiral: '#d9629f', centro: '#7a0048' },
  { x: 70, y: 20, cuerpo: 'rollo-a', borde: '#ffffff', espiral: '#f3b9d7', centro: '#c8007a' },
];

export default function RollosTela() {
  return (
    <svg className="login-escena" viewBox="0 0 823 900" preserveAspectRatio="xMaxYMin slice" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="rollo-a" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset=".55" stopColor="#fde6f2" />
          <stop offset="1" stopColor="#f3b9d7" />
        </linearGradient>
        <linearGradient id="rollo-b" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffc4e2" />
          <stop offset=".55" stopColor="#f59ac8" />
          <stop offset="1" stopColor="#d9629f" />
        </linearGradient>
        <linearGradient id="rollo-c" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ff58ad" />
          <stop offset=".55" stopColor="#ec008b" />
          <stop offset="1" stopColor="#a50065" />
        </linearGradient>
        <linearGradient id="escena-tela" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f3b9d7" />
          <stop offset=".3" stopColor="#ffffff" />
          <stop offset=".65" stopColor="#fde6f2" />
          <stop offset="1" stopColor="#f59ac8" />
        </linearGradient>
        <linearGradient id="escena-piso" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#a50065" stopOpacity="0" />
          <stop offset="1" stopColor="#a50065" stopOpacity=".35" />
        </linearGradient>
        <filter id="escena-grano">
          <feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        {/* La tela se "desenrolla": este recorte crece de arriba hacia abajo al cargar. */}
        <clipPath id="escena-recorte">
          <rect className="tela-cortina" x="-80" y="370" width="1040" height="560" />
        </clipPath>
      </defs>

      <path d="M260 900 C430 820 600 780 823 760 L823 900 Z" fill="url(#escena-piso)" />

      <g clipPath="url(#escena-recorte)">
        <g className="tela-cae">
          <g className="tela-ondea">
            <path
              d="M450 378 L737 378 C780 450 812 490 860 540 L900 900 L688 900 C700 822 676 742 604 656 C528 566 432 500 450 378 Z"
              fill="url(#escena-tela)"
            />
            <path d="M450 378 C432 500 528 566 604 656 C676 742 700 822 688 900" fill="none" stroke="#f59ac8" strokeOpacity=".9" strokeWidth="8" />
            <path d="M540 378 C536 484 612 560 672 640 S750 812 748 900" fill="none" stroke="#f3b9d7" strokeOpacity=".9" strokeWidth="2" />
            <path d="M640 378 C652 462 718 530 768 606 S823 742 823 790" fill="none" stroke="#f59ac8" strokeOpacity=".7" strokeWidth="1.5" />
          </g>
        </g>
      </g>

      <g className="escena-rollos">
        <g transform="translate(330 110) scale(.74)">
          {ROLLOS.map((r, i) => {
            const cy = r.y + 60;
            return (
              // El <g> de afuera hace la entrada; el de adentro, el efecto del cursor.
              <g key={r.cuerpo} className="rollo" style={{ '--i': ROLLOS.length - 1 - i }}>
                <g className={r.fijo ? undefined : 'rollo-cuerpo'}>
                  <rect x={r.x} y={r.y} width="400" height="120" rx="8" fill={`url(#${r.cuerpo})`} />
                  <ellipse cx={r.x} cy={cy} rx="38" ry="60" fill={r.borde} />
                  <ellipse cx={r.x} cy={cy} rx="26" ry="42" fill="none" stroke={r.espiral} strokeWidth="2" />
                  <ellipse cx={r.x} cy={cy} rx="14" ry="24" fill="none" stroke={r.espiral} strokeWidth="2" />
                  <ellipse cx={r.x} cy={cy} rx="6" ry="10" fill={r.centro} />
                </g>
              </g>
            );
          })}
        </g>
      </g>

      <rect width="823" height="900" filter="url(#escena-grano)" opacity=".05" />
    </svg>
  );
}
