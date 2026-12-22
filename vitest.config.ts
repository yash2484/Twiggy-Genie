import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["src/**/*.test.ts", "tests/**/*.test.ts", "evals/**/*.test.ts"],
    // Black-box tests run over HTTP with their own config: npm run test:conformance.
    exclude: [...configDefaults.exclude, "tests/conformance/**"],
    globalSetup: ["tests/global-setup.ts"],
    // Integration tests share one Postgres database, so files run one at a time.
    fileParallelism: false,
    // They take a fraction of this on an idle machine. The rest is for a busy one.
    testTimeout: 20_000,
  },
});
