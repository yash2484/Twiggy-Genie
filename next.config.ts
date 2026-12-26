import type { NextConfig } from "next";

const securityHeaders = [
  // No other site may show the app in a frame and lead someone to click "Yes, place it".
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // The microphone is for speaking to Genie.
  { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self)" },
];

const nextConfig: NextConfig = {
  // Keep generated agent notes out of the repo.
  agentRules: false,
  poweredByHeader: false,
  headers: async () => [{ source: "/:path*", headers: securityHeaders }],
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
