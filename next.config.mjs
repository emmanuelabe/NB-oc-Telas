/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // Protecciones del navegador para todo lo que responde la app (la de programas está en src/middleware.js).
  async headers() {
    return [
      {
        source: '/:ruta*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'same-origin' },
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' },
        ],
      },
      {
        // Solo en producción por internet: el navegador entra siempre por conexión segura (https).
        source: '/:ruta*',
        has: [{ type: 'host', value: 'nautyblueoc\\.top' }],
        headers: [{ key: 'Strict-Transport-Security', value: 'max-age=15552000' }],
      },
    ];
  },
  // pdfmake (reportes en PDF) lee sus fuentes desde node_modules: se carga tal cual, sin empaquetarlo.
  serverExternalPackages: ['pdfmake'],
  experimental: {
    serverActions: {
      // Permite subir varias fotos de tela en una misma orden.
      bodySizeLimit: '25mb',
    },
  },
};

export default nextConfig;
