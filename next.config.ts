import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pdf-lib and the Neon driver run on the Node.js runtime in API routes.
  serverExternalPackages: ["pdf-lib", "@neondatabase/serverless"],
};

export default nextConfig;
