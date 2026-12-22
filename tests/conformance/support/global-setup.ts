import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    baseUrl: string;
  }
}

/**
 * Runs once before any server test. BASE_URL is read here because Vite overwrites
 * `process.env.BASE_URL` with "/" inside test workers, so tests get it through `inject`.
 */
export default async function setup(project: TestProject) {
  const baseUrl = (process.env.BASE_URL || "http://localhost:3000").replace(/\/+$/, "");
  if (!/^https?:\/\//.test(baseUrl)) {
    throw new Error(`BASE_URL must start with http:// or https://, got "${baseUrl}".`);
  }
  try {
    // Any HTTP answer counts. The long timeout covers a sleeping free-tier deployment.
    await fetch(baseUrl, { redirect: "manual", signal: AbortSignal.timeout(30_000) });
  } catch (error) {
    // fetch hides the useful part, such as ECONNREFUSED, on the cause.
    const { cause } = error as { cause?: { code?: string } };
    throw new Error(
      `Cannot reach BASE_URL ${baseUrl} (${cause?.code ?? String(error)}). ` +
        "Start the server, or set BASE_URL to the deployment to test.",
    );
  }
  project.provide("baseUrl", baseUrl);
}
