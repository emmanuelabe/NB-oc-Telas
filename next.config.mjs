/** @type {import('next').NextConfig} */
const nextConfig = {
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
