import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * Black-box conformance over HTTP. `server` needs a running app at BASE_URL (default
 * http://localhost:3000). `oracle` tests the suite's own helpers and needs nothing.
 */
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    tags: [{ name: "slow", description: "Waits for the delivery simulator to move an order" }],
    projects: [
      {
        extends: true,
        test: { name: "oracle", include: ["tests/conformance/unit/**/*.test.ts"] },
      },
      {
        extends: true,
        test: {
          name: "server",
          include: ["tests/conformance/*.test.ts"],
          globalSetup: ["tests/conformance/support/global-setup.ts"],
          setupFiles: ["tests/conformance/support/setup.ts"],
          // Room for a cold start on a free tier. Every test mints its own user, so files can
          // run in parallel; the cap keeps a small deployment from being swamped.
          testTimeout: 60_000,
          hookTimeout: 60_000,
          maxWorkers: 4,
          // Projects with different worker counts need their own group. Self-tests go first.
          sequence: { groupOrder: 1 },
        },
      },
    ],
  },
});
