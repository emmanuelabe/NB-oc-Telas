/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverActions: {
      // Permite subir varias fotos de tela en una misma orden.
      bodySizeLimit: '25mb',
    },
  },
};

export default nextConfig;
