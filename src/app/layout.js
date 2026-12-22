import DespertarPantalla from '@/components/DespertarPantalla';
import './globals.css';

export const metadata = {
  title: 'Nauty Blue · Compras',
  description: 'Registro de órdenes de compra de telas',
  // Para instalar la app en el celular o la tablet (en iPhone/iPad las notificaciones solo llegan así).
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Nauty Blue' },
};

// Pantalla del celular y la tableta: ancho del equipo, la barra del navegador en rosado y,
// con la app instalada en el iPhone, el contenido llega hasta los bordes (respetando el notch).
export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#d4007f',
};

export default function RootLayout({ children }) {
  return (
    <html lang="es">
      <body>
        {children}
        <DespertarPantalla />
      </body>
    </html>
  );
}
