import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    agentUpgrade: "security",
  },
  poweredByHeader: false,
  allowedDevOrigins: ["*.trycloudflare.com"],
  turbopack: { root: process.cwd() },
};

export default nextConfig;
