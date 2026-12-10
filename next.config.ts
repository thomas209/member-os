import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  images: {
    loader: "custom",
    loaderFile: "./lib/cloudinary-loader.ts",
    remotePatterns: [
      { protocol: "https", hostname: "res.cloudinary.com" },
    ],
  },
  experimental: {
    missingSuspenseWithCSRBailout: false,
    // Panel: una seccion ya cargada (o precargada desde el menu) se reusa 30 s
    // al volver a ella, asi cambiar de seccion es instantaneo. Despues de 30 s
    // se vuelve a pedir al servidor. Guardar algo (router.refresh) la actualiza igual.
    staleTimes: { dynamic: 30 },
  },
};

export default nextConfig;
