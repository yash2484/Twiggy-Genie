import { z } from "zod";

/** An empty line in an env file means "not set". */
const unlessEmpty = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema);
const optional = <T extends z.ZodType>(schema: T) => unlessEmpty(schema.optional());

/** Vercel tells the app its public domain, so only another host has to set APP_URL. */
function ownAddress(): string {
  const domain = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return domain ? `https://${domain}` : "http://localhost:3000";
}

const schema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  APP_URL: unlessEmpty(z.url().default(ownAddress)),
  BETTER_AUTH_SECRET: optional(z.string().min(32)),
  GENIE_BASE_URL: optional(z.url()),
  GENIE_API_KEY: optional(z.string()),
  GENIE_MODEL: optional(z.string()),
  GENIE_FALLBACK_BASE_URL: optional(z.url()),
  GENIE_FALLBACK_API_KEY: optional(z.string()),
  GENIE_FALLBACK_MODEL: optional(z.string()),
  /** Messages a day. They cap what a public demo can spend on the model. */
  GENIE_DAILY_USER_LIMIT: unlessEmpty(z.coerce.number().int().positive().default(80)),
  GENIE_DAILY_TOTAL_LIMIT: unlessEmpty(z.coerce.number().int().positive().default(2000)),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

/** Read on first use, not at import, so `next build` and unit tests do not need secrets. */
export function env(): Env {
  if (!cached) {
    const parsed = schema.safeParse(process.env);
    if (!parsed.success) {
      throw new Error(`Invalid environment:\n${z.prettifyError(parsed.error)}`);
    }
    cached = parsed.data;
  }
  return cached;
}
