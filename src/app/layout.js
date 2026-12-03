import './globals.css';

export const metadata = {
  title: 'Nauty Blue · Compras',
  description: 'Registro de órdenes de compra de telas',
};

export default function RootLayout({ children }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
