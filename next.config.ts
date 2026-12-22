import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep generated agent notes out of the repo.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // pg uses dynamic requires, so it stays outside the server bundle.
  serverExternalPackages: ["pg"],
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
