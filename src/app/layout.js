import './globals.css';

export const metadata = {
  title: 'Nauty Blue · Compras',
  description: 'Registro de órdenes de compra de telas',
  // Para instalar la app en el celular o la tablet (en iPhone/iPad las notificaciones solo llegan así).
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Nauty Blue' },
};

export default function RootLayout({ children }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
